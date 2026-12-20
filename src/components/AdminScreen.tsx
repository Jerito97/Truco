import { useEffect, useMemo, useState } from 'react'
import type { User } from '../types'
import { formatDate } from '../lib/formatDate'
import { BetaBadge } from './BetaBadge'
import { ConfirmDialog, DialogButtons, Overlay } from './Dialog'
import { SeasonRecapScreen } from './SeasonRecapScreen'
import { useScrollToTop } from '../state/useScrollToTop'
import { ScreenHeader } from './ScreenHeader'
import { CalendarIcon, ChatIcon, RefreshIcon, SearchIcon, TrophyIcon } from './icons'

interface AdminUser {
  id: string
  name: string
  created_at: string
  is_admin: boolean
}

interface AdminMatch {
  id: string
  played_at: string
  team_a_name: string
  team_b_name: string
  team_a_player_ids: string[]
  team_b_player_ids: string[]
  team_a_player_names: string[]
  team_b_player_names: string[]
  score_a: number
  score_b: number
  winner: 'A' | 'B'
  pica_pica_played: boolean
  pica_pica_total_a: number
  pica_pica_total_b: number
  // Quién estaba logueado en el dispositivo que creó el partido — no
  // necesariamente uno de los jugadores. Null en partidos guardados antes de
  // este campo, o si quien lo creó borró su cuenta.
  recorded_by_user_id: string | null
  recorded_by_name: string | null
}

interface AdminTournamentTeam {
  name: string
  playerNames: string[]
}

interface AdminTournament {
  id: string
  name: string
  format: 'eliminacion' | 'todos_contra_todos'
  status: 'en_curso' | 'finalizado'
  teams: AdminTournamentTeam[]
  champion_team_index: number | null
  created_by: string
  created_at: string
  finished_at: string | null
}

interface AdminAuditEntry {
  id: string
  actor_user_id: string
  actor_name: string | null
  action: string
  target_id: string | null
  details: Record<string, unknown>
  created_at: string
}

// Ventana generosa (los reintentos de la cola offline pueden tardar en
// disparar si el celular estuvo sin señal un rato) para no cruzar dos
// partidos iguales jugados en días distintos por pura coincidencia.
const DUPLICATE_WINDOW_MS = 3 * 60 * 60 * 1000

function duplicateKey(m: AdminMatch): string {
  const a = [...m.team_a_player_ids].sort().join(',')
  const b = [...m.team_b_player_ids].sort().join(',')
  return `${a}|${b}|${m.score_a}|${m.score_b}|${m.winner}`
}

// Agrupa partidos con exactamente los mismos jugadores (de cada lado),
// mismo resultado y jugados cerca en el tiempo: es la firma que deja el bug
// de sincronización viejo (antes de que el guardado tuviera client_id) al
// reintentar y guardar el mismo partido dos veces.
function findDuplicateIds(matches: AdminMatch[]): Set<string> {
  const groups = new Map<string, AdminMatch[]>()
  for (const m of matches) {
    const key = duplicateKey(m)
    const group = groups.get(key)
    if (group) group.push(m)
    else groups.set(key, [m])
  }
  const duplicateIds = new Set<string>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const sorted = [...group].sort((a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime())
    for (let i = 1; i < sorted.length; i++) {
      const gap = new Date(sorted[i].played_at).getTime() - new Date(sorted[i - 1].played_at).getTime()
      if (gap <= DUPLICATE_WINDOW_MS) {
        duplicateIds.add(sorted[i - 1].id)
        duplicateIds.add(sorted[i].id)
      }
    }
  }
  return duplicateIds
}

function matchMatchesQuery(m: AdminMatch, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  return (
    m.team_a_name.toLowerCase().includes(q) ||
    m.team_b_name.toLowerCase().includes(q) ||
    m.team_a_player_names.some((n) => n.toLowerCase().includes(q)) ||
    m.team_b_player_names.some((n) => n.toLowerCase().includes(q)) ||
    (m.recorded_by_name ?? '').toLowerCase().includes(q)
  )
}

function MergeUserDialog({
  fromUser,
  users,
  onMerge,
  onCancel,
}: {
  fromUser: AdminUser | null
  users: AdminUser[]
  onMerge: (fromId: string, intoId: string) => void
  onCancel: () => void
}) {
  const [intoId, setIntoId] = useState('')
  const otherUsers = useMemo(
    () => users.filter((u) => u.id !== fromUser?.id),
    [users, fromUser],
  )

  useEffect(() => {
    if (fromUser) setIntoId('')
  }, [fromUser])

  if (!fromUser) return null

  const intoUser = otherUsers.find((u) => u.id === intoId)

  return (
    <Overlay onDismiss={onCancel}>
      <h3 className="font-poster text-xl mb-2" style={{ color: 'var(--color-paper-50)' }}>
        Fusionar usuario
      </h3>
      <p className="text-sm opacity-80 mb-3" style={{ color: 'var(--color-paper-100)' }}>
        Todos los partidos de <strong>{fromUser.name}</strong> van a pasar a la cuenta que elijas, y{' '}
        <strong>{fromUser.name}</strong> se va a borrar. No se puede deshacer.
      </p>
      <select
        value={intoId}
        onChange={(e) => setIntoId(e.target.value)}
        className="w-full rounded-lg px-3 py-2.5 border outline-none text-sm"
        style={scoreInputStyle}
      >
        <option value="" disabled>
          Elegí la cuenta que queda
        </option>
        {otherUsers.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <DialogButtons
        cancelLabel="Cancelar"
        confirmLabel="Fusionar"
        danger
        confirmDisabled={!intoUser}
        onCancel={onCancel}
        onConfirm={() => intoUser && onMerge(fromUser.id, intoUser.id)}
      />
    </Overlay>
  )
}

function UsersPanel({ currentUser }: { currentUser: User }) {
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AdminUser | null>(null)
  const [mergingUser, setMergingUser] = useState<AdminUser | null>(null)
  const [query, setQuery] = useState('')

  const load = () => {
    setError(null)
    fetch(`/api/admin/users?requesterId=${encodeURIComponent(currentUser.id)}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<AdminUser[]>
      })
      .then(setUsers)
      .catch(() => setError('No se pudo cargar la lista de usuarios.'))
  }

  useEffect(load, [currentUser.id])

  const startEdit = (u: AdminUser) => {
    setEditingId(u.id)
    setEditValue(u.name)
  }

  const saveEdit = async (id: string) => {
    if (busyId === id) return
    const name = editValue.trim()
    setEditingId(null)
    if (!name) return
    setBusyId(id)
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId: currentUser.id, name }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo renombrar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  const setAdmin = async (u: AdminUser, isAdminNext: boolean) => {
    setBusyId(u.id)
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId: currentUser.id, isAdmin: isAdminNext }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo actualizar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (u: AdminUser) => {
    setPendingDelete(null)
    setBusyId(u.id)
    try {
      const res = await fetch(`/api/admin/users/${u.id}?requesterId=${encodeURIComponent(currentUser.id)}`, {
        method: 'DELETE',
      })
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo borrar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  const merge = async (fromId: string, intoId: string) => {
    setMergingUser(null)
    setBusyId(fromId)
    try {
      const res = await fetch(`/api/admin/users/${fromId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId: currentUser.id, intoUserId: intoId }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo fusionar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  const visibleUsers = useMemo(() => {
    if (!users) return users
    const q = query.trim().toLowerCase()
    if (!q) return users
    return users.filter((u) => u.name.toLowerCase().includes(q))
  }, [users, query])

  // Para poder ver de un vistazo si se registró alguien que no reconocés
  // (hoy cualquiera puede crear un usuario, no hay invitación ni nada que
  // lo filtre): los 5 más nuevos, sin importar la búsqueda de abajo.
  const recentUsers = useMemo(() => {
    if (!users) return []
    return [...users].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
  }, [users])

  return (
    <div>
      {error && (
        <p className="text-sm text-center py-2" style={{ color: '#d9695f' }}>
          {error}
        </p>
      )}
      {users === null && !error && <p className="text-center opacity-60 py-6">Cargando...</p>}
      {users && users.length === 0 && <p className="text-center opacity-60 py-6">No hay usuarios registrados.</p>}

      {users && users.length > 0 && (
        <>
          {recentUsers.length > 0 && (
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1 mb-2.5">Últimos registrados</p>
              <div
                className="rounded-xl border divide-y"
                style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}
              >
                {recentUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center gap-2 px-3 py-2 text-sm"
                    style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}
                  >
                    <span className="flex-1 truncate" style={{ color: 'var(--color-paper-100)' }}>
                      {u.name}
                      {u.is_admin && (
                        <span className="ml-2 text-xs" style={{ color: 'var(--color-ember-500)' }}>
                          admin
                        </span>
                      )}
                    </span>
                    <span className="text-xs opacity-60 shrink-0">{formatDate(u.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="relative mb-2">
            <SearchIcon
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none"
              style={{ color: 'var(--color-paper-100)' }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar usuario..."
              className="w-full rounded-lg pl-9 pr-3 py-2 border outline-none text-sm"
              style={scoreInputStyle}
            />
          </div>

          <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
            {visibleUsers?.map((u) => (
              <div key={u.id} className="flex items-center gap-2 py-3">
                {editingId === u.id ? (
                  <input
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onBlur={() => saveEdit(u.id)}
                    autoFocus
                    maxLength={40}
                    className="flex-1 rounded-md px-2 py-1 border outline-none"
                    style={{
                      borderColor: 'var(--color-ember-600)',
                      backgroundColor: 'rgba(0,0,0,0.2)',
                      color: 'var(--color-paper-50)',
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => startEdit(u)}
                    disabled={busyId === u.id}
                    className="flex-1 text-left truncate disabled:opacity-30"
                    style={{ color: 'var(--color-paper-100)' }}
                  >
                    {u.name}
                    {u.is_admin && (
                      <span className="ml-2 text-xs" style={{ color: 'var(--color-ember-500)' }}>
                        admin
                      </span>
                    )}
                    {u.id === currentUser.id && <span className="ml-2 text-xs opacity-50">(vos)</span>}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAdmin(u, !u.is_admin)}
                  disabled={busyId === u.id}
                  className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                  style={{
                    borderColor: u.is_admin ? '#8a3f38' : 'var(--color-wood-600)',
                    color: u.is_admin ? '#d9695f' : 'var(--color-paper-100)',
                  }}
                >
                  {u.is_admin ? 'Quitar admin' : 'Hacer admin'}
                </button>
                <button
                  type="button"
                  onClick={() => setMergingUser(u)}
                  disabled={busyId === u.id || (users?.length ?? 0) < 2}
                  className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                  style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
                >
                  Fusionar
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(u)}
                  disabled={busyId === u.id}
                  className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                  style={{ borderColor: '#8a3f38', color: '#d9695f' }}
                >
                  Borrar
                </button>
              </div>
            ))}
            {visibleUsers?.length === 0 && (
              <p className="text-center opacity-60 py-6 text-sm">Ningún usuario coincide con la búsqueda.</p>
            )}
          </div>
        </>
      )}

      <MergeUserDialog
        fromUser={mergingUser}
        users={users ?? []}
        onMerge={merge}
        onCancel={() => setMergingUser(null)}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title="¿Borrar usuario?"
        message={pendingDelete ? `¿Borrar a "${pendingDelete.name}"? Esto no se puede deshacer.` : ''}
        confirmLabel="Borrar"
        danger
        onConfirm={() => pendingDelete && remove(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}

interface MatchEditFields {
  teamAName: string
  teamBName: string
  scoreA: number
  scoreB: number
  winner: 'A' | 'B'
  teamAPlayerIds?: string[]
  teamAPlayerNames?: string[]
  teamBPlayerIds?: string[]
  teamBPlayerNames?: string[]
  picaPicaTotalA?: number
  picaPicaTotalB?: number
}

const scoreInputStyle = {
  borderColor: 'rgba(203, 170, 106, 0.35)',
  backgroundColor: 'rgba(0,0,0,0.2)',
  color: 'var(--color-paper-50)',
}

interface PlayerSearchResult {
  id: string
  name: string
}

// Fila de un jugador dentro del editor de partido: muestra el nombre actual
// y, si se toca "Cambiar", un buscador compacto para reemplazarlo por otro
// usuario ya registrado (nunca cambia el tamaño del equipo, solo quién ocupa
// ese lugar).
function PlayerSlot({
  name,
  excludeIds,
  currentUserId,
  onPick,
}: {
  name: string
  excludeIds: string[]
  currentUserId: string
  onPick: (user: PlayerSearchResult) => void
}) {
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlayerSearchResult[]>([])

  useEffect(() => {
    if (!editing) return
    const controller = new AbortController()
    const t = setTimeout(() => {
      fetch(`/api/users/search?q=${encodeURIComponent(query)}&exclude=${excludeIds.join(',')}&userId=${currentUserId}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? (r.json() as Promise<PlayerSearchResult[]>) : Promise.reject()))
        .then(setResults)
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          setResults([])
        })
    }, 200)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, query])

  return (
    <div className="rounded-lg border px-2.5 py-2" style={{ borderColor: 'rgba(203, 170, 106, 0.2)' }}>
      <div className="flex items-center gap-2">
        <span className="flex-1 truncate text-sm" style={{ color: 'var(--color-paper-100)' }}>
          {name}
        </span>
        <button
          type="button"
          onClick={() => {
            setEditing((v) => !v)
            setQuery('')
            setResults([])
          }}
          className="text-xs font-bold px-2 py-1 rounded-md border shrink-0"
          style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
        >
          {editing ? 'Cerrar' : 'Cambiar'}
        </button>
      </div>
      {editing && (
        <div className="mt-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar jugador..."
            autoFocus
            className="w-full rounded-md px-2 py-1.5 border outline-none text-sm"
            style={scoreInputStyle}
          />
          <div className="mt-1.5 max-h-32 overflow-y-auto space-y-1">
            {results.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  onPick(u)
                  setEditing(false)
                }}
                className="w-full text-left text-sm px-2 py-1.5 rounded-md"
                style={{ backgroundColor: 'rgba(203, 170, 106, 0.08)', color: 'var(--color-paper-100)' }}
              >
                {u.name}
              </button>
            ))}
            {results.length === 0 && (
              <p className="text-xs opacity-50 px-2 py-1">{query ? 'Nadie con ese nombre.' : 'Escribí para buscar.'}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function EditMatchDialog({
  match,
  currentUserId,
  onSave,
  onCancel,
}: {
  match: AdminMatch | null
  currentUserId: string
  onSave: (id: string, fields: MatchEditFields) => void
  onCancel: () => void
}) {
  const [teamAName, setTeamAName] = useState('')
  const [teamBName, setTeamBName] = useState('')
  const [scoreA, setScoreA] = useState('')
  const [scoreB, setScoreB] = useState('')
  const [teamAIds, setTeamAIds] = useState<string[]>([])
  const [teamANames, setTeamANames] = useState<string[]>([])
  const [teamBIds, setTeamBIds] = useState<string[]>([])
  const [teamBNames, setTeamBNames] = useState<string[]>([])
  const [picaPicaTotalA, setPicaPicaTotalA] = useState('')
  const [picaPicaTotalB, setPicaPicaTotalB] = useState('')
  const [playersChanged, setPlayersChanged] = useState(false)

  // Se re-arma con los datos del partido cada vez que se abre uno nuevo (en
  // vez de arrastrar lo que había quedado tipeado del partido anterior).
  useEffect(() => {
    if (!match) return
    setTeamAName(match.team_a_name)
    setTeamBName(match.team_b_name)
    setScoreA(String(match.score_a))
    setScoreB(String(match.score_b))
    setTeamAIds([...match.team_a_player_ids])
    setTeamANames([...match.team_a_player_names])
    setTeamBIds([...match.team_b_player_ids])
    setTeamBNames([...match.team_b_player_names])
    setPicaPicaTotalA(String(match.pica_pica_total_a))
    setPicaPicaTotalB(String(match.pica_pica_total_b))
    setPlayersChanged(false)
  }, [match])

  if (!match) return null

  const parsedA = Number(scoreA)
  const parsedB = Number(scoreB)
  const scoresValid = Number.isInteger(parsedA) && parsedA >= 0 && Number.isInteger(parsedB) && parsedB >= 0
  // No hay empates en este juego (siempre hay un ganador): en vez de dejar
  // elegir el ganador aparte del marcador (podía quedar uno sin el otro,
  // ej. 5-3 guardado con "ganó B"), el ganador se calcula solo a partir del
  // marcador y no se puede guardar mientras estén empatados.
  const tied = scoresValid && parsedA === parsedB
  const winner: 'A' | 'B' = parsedA > parsedB ? 'A' : 'B'
  const parsedPicaA = Number(picaPicaTotalA)
  const parsedPicaB = Number(picaPicaTotalB)
  const picaValid = Number.isInteger(parsedPicaA) && parsedPicaA >= 0 && Number.isInteger(parsedPicaB) && parsedPicaB >= 0
  const valid = teamAName.trim().length > 0 && teamBName.trim().length > 0 && scoresValid && !tied && picaValid

  const replaceSlot = (team: 'A' | 'B', index: number, user: PlayerSearchResult) => {
    setPlayersChanged(true)
    if (team === 'A') {
      setTeamAIds((ids) => ids.map((id, i) => (i === index ? user.id : id)))
      setTeamANames((names) => names.map((n, i) => (i === index ? user.name : n)))
    } else {
      setTeamBIds((ids) => ids.map((id, i) => (i === index ? user.id : id)))
      setTeamBNames((names) => names.map((n, i) => (i === index ? user.name : n)))
    }
  }

  const allSelectedIds = [...teamAIds, ...teamBIds]

  return (
    <Overlay onDismiss={onCancel}>
      <h3 className="font-poster text-xl mb-3" style={{ color: 'var(--color-paper-50)' }}>
        Editar partido
      </h3>
      <div className="space-y-2.5 max-h-[70vh] overflow-y-auto pr-0.5">
        <input
          value={teamAName}
          onChange={(e) => setTeamAName(e.target.value)}
          placeholder="Nombre del equipo A"
          maxLength={40}
          className="w-full rounded-lg px-3 py-2 border outline-none text-sm"
          style={scoreInputStyle}
        />
        <div className="space-y-1.5">
          {teamANames.map((n, i) => (
            <PlayerSlot
              key={`a-${i}`}
              name={n}
              excludeIds={allSelectedIds.filter((id) => id !== teamAIds[i])}
              currentUserId={currentUserId}
              onPick={(u) => replaceSlot('A', i, u)}
            />
          ))}
        </div>

        <input
          value={teamBName}
          onChange={(e) => setTeamBName(e.target.value)}
          placeholder="Nombre del equipo B"
          maxLength={40}
          className="w-full rounded-lg px-3 py-2 border outline-none text-sm"
          style={scoreInputStyle}
        />
        <div className="space-y-1.5">
          {teamBNames.map((n, i) => (
            <PlayerSlot
              key={`b-${i}`}
              name={n}
              excludeIds={allSelectedIds.filter((id) => id !== teamBIds[i])}
              currentUserId={currentUserId}
              onPick={(u) => replaceSlot('B', i, u)}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            value={scoreA}
            onChange={(e) => setScoreA(e.target.value)}
            className="w-full rounded-lg px-3 py-2 border outline-none text-center font-num"
            style={scoreInputStyle}
          />
          <span className="opacity-50 shrink-0">-</span>
          <input
            type="number"
            inputMode="numeric"
            value={scoreB}
            onChange={(e) => setScoreB(e.target.value)}
            className="w-full rounded-lg px-3 py-2 border outline-none text-center font-num"
            style={scoreInputStyle}
          />
        </div>
        <p
          className="text-xs text-center font-bold py-1"
          style={{ color: tied ? '#d9695f' : 'var(--color-ember-500)' }}
        >
          {tied
            ? 'El marcador no puede quedar empatado'
            : `Ganó ${winner === 'A' ? teamAName.trim() || 'equipo A' : teamBName.trim() || 'equipo B'}`}
        </p>

        {match.pica_pica_played && (
          <div className="rounded-lg border px-2.5 py-2" style={{ borderColor: 'rgba(203, 170, 106, 0.2)' }}>
            <p className="text-xs opacity-60 mb-1.5">Pica-pica (total)</p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                value={picaPicaTotalA}
                onChange={(e) => setPicaPicaTotalA(e.target.value)}
                className="w-full rounded-lg px-3 py-2 border outline-none text-center font-num text-sm"
                style={scoreInputStyle}
              />
              <span className="opacity-50 shrink-0">-</span>
              <input
                type="number"
                inputMode="numeric"
                value={picaPicaTotalB}
                onChange={(e) => setPicaPicaTotalB(e.target.value)}
                className="w-full rounded-lg px-3 py-2 border outline-none text-center font-num text-sm"
                style={scoreInputStyle}
              />
            </div>
          </div>
        )}
      </div>
      <DialogButtons
        cancelLabel="Cancelar"
        confirmLabel="Guardar"
        confirmDisabled={!valid}
        onCancel={onCancel}
        onConfirm={() =>
          valid &&
          onSave(match.id, {
            teamAName: teamAName.trim(),
            teamBName: teamBName.trim(),
            scoreA: parsedA,
            scoreB: parsedB,
            winner,
            ...(playersChanged
              ? { teamAPlayerIds: teamAIds, teamAPlayerNames: teamANames, teamBPlayerIds: teamBIds, teamBPlayerNames: teamBNames }
              : {}),
            ...(match.pica_pica_played ? { picaPicaTotalA: parsedPicaA, picaPicaTotalB: parsedPicaB } : {}),
          })
        }
      />
    </Overlay>
  )
}

function MatchesPanel({ currentUser }: { currentUser: User }) {
  const [matches, setMatches] = useState<AdminMatch[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AdminMatch | null>(null)
  const [editingMatch, setEditingMatch] = useState<AdminMatch | null>(null)
  const [onlyDuplicates, setOnlyDuplicates] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false)

  const load = () => {
    setError(null)
    setSelected(new Set())
    fetch(`/api/admin/matches?requesterId=${encodeURIComponent(currentUser.id)}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<{ matches: AdminMatch[]; hasMore: boolean }>
      })
      .then((data) => {
        setMatches(data.matches)
        setHasMore(data.hasMore)
      })
      .catch(() => setError('No se pudo cargar la lista de partidos.'))
  }

  useEffect(load, [currentUser.id])

  const loadMore = async () => {
    if (loadingMore || !matches) return
    setLoadingMore(true)
    try {
      const res = await fetch(
        `/api/admin/matches?requesterId=${encodeURIComponent(currentUser.id)}&offset=${matches.length}`,
      )
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { matches: AdminMatch[]; hasMore: boolean }
      setMatches((prev) => [...(prev ?? []), ...data.matches])
      setHasMore(data.hasMore)
    } catch {
      setError('No se pudo cargar más partidos.')
    } finally {
      setLoadingMore(false)
    }
  }

  const duplicateIds = useMemo(() => findDuplicateIds(matches ?? []), [matches])
  // Si se borraron todos los duplicados (o ya no quedan), el toggle se
  // apaga solo: si no, la lista queda filtrada por un "ver duplicados" que
  // ya no tiene sentido mostrar prendido.
  useEffect(() => {
    if (onlyDuplicates && duplicateIds.size === 0) setOnlyDuplicates(false)
  }, [onlyDuplicates, duplicateIds])
  const queriedMatches = useMemo(
    () => (matches ? matches.filter((m) => matchMatchesQuery(m, query.trim())) : matches),
    [matches, query],
  )
  const visibleMatches =
    queriedMatches && onlyDuplicates ? queriedMatches.filter((m) => duplicateIds.has(m.id)) : queriedMatches

  const remove = async (m: AdminMatch) => {
    setPendingDelete(null)
    setBusyId(m.id)
    try {
      const res = await fetch(`/api/admin/matches/${m.id}?requesterId=${encodeURIComponent(currentUser.id)}`, {
        method: 'DELETE',
      })
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo borrar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const bulkDelete = async () => {
    setConfirmingBulkDelete(false)
    setBulkDeleting(true)
    setError(null)
    try {
      for (const id of selected) {
        const res = await fetch(`/api/admin/matches/${id}?requesterId=${encodeURIComponent(currentUser.id)}`, {
          method: 'DELETE',
        })
        if (!res.ok && res.status !== 204) {
          setError('Algunos partidos no se pudieron borrar.')
        }
      }
      load()
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBulkDeleting(false)
    }
  }

  const saveEdit = async (id: string, fields: MatchEditFields) => {
    setEditingMatch(null)
    setBusyId(id)
    try {
      const res = await fetch(`/api/admin/matches/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId: currentUser.id, ...fields }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo guardar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      {error && (
        <p className="text-sm text-center py-2" style={{ color: '#d9695f' }}>
          {error}
        </p>
      )}
      {matches === null && !error && <p className="text-center opacity-60 py-6">Cargando...</p>}
      {matches && matches.length === 0 && <p className="text-center opacity-60 py-6">No hay partidos registrados.</p>}

      {matches && matches.length > 0 && (
        <>
          <div className="relative mb-2">
            <SearchIcon
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50 pointer-events-none"
              style={{ color: 'var(--color-paper-100)' }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por jugador o equipo..."
              className="w-full rounded-lg pl-9 pr-3 py-2 border outline-none text-sm"
              style={scoreInputStyle}
            />
          </div>

          <button
            type="button"
            onClick={() => setOnlyDuplicates((v) => !v)}
            disabled={duplicateIds.size === 0}
            className="w-full text-xs font-bold py-2 mb-2 rounded-lg border disabled:opacity-40"
            style={{
              borderColor: duplicateIds.size > 0 ? '#8a6a2e' : 'var(--color-wood-600)',
              color: duplicateIds.size > 0 ? 'var(--color-ember-500)' : 'var(--color-paper-100)',
              backgroundColor: onlyDuplicates ? 'rgba(203, 170, 106, 0.1)' : 'transparent',
            }}
          >
            {duplicateIds.size === 0
              ? 'No se encontraron posibles duplicados'
              : onlyDuplicates
                ? `Mostrando ${duplicateIds.size} posibles duplicados — tocá para ver todos`
                : `⚠ ${duplicateIds.size} partidos parecen duplicados — tocá para verlos`}
          </button>

          {onlyDuplicates && (
            <button
              type="button"
              onClick={() => setConfirmingBulkDelete(true)}
              disabled={selected.size === 0 || bulkDeleting}
              className="w-full text-xs font-bold py-2 mb-2 rounded-lg border disabled:opacity-40"
              style={{ borderColor: '#8a3f38', color: '#d9695f' }}
            >
              {bulkDeleting
                ? 'Borrando...'
                : selected.size === 0
                  ? 'Marcá los que quieras borrar'
                  : `Borrar ${selected.size} seleccionados`}
            </button>
          )}

          <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
            {visibleMatches?.map((m) => (
              <div key={m.id} className="flex items-center gap-2 py-3">
                {onlyDuplicates && (
                  <input
                    type="checkbox"
                    checked={selected.has(m.id)}
                    onChange={() => toggleSelected(m.id)}
                    className="shrink-0 w-4 h-4"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm" style={{ color: 'var(--color-paper-100)' }}>
                    {m.team_a_player_names.join(', ')} <span className="opacity-40">vs</span>{' '}
                    {m.team_b_player_names.join(', ')}
                    {duplicateIds.has(m.id) && (
                      <span className="ml-2 text-xs font-bold" style={{ color: '#d9695f' }}>
                        ¿duplicado?
                      </span>
                    )}
                  </p>
                  <p className="text-xs opacity-50 mt-0.5">
                    {formatDate(m.played_at)} · {m.score_a} - {m.score_b}
                  </p>
                  <p className="text-xs opacity-50 mt-0.5">
                    Anotado por: {m.recorded_by_name ?? '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingMatch(m)}
                  disabled={busyId === m.id}
                  className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                  style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(m)}
                  disabled={busyId === m.id}
                  className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                  style={{ borderColor: '#8a3f38', color: '#d9695f' }}
                >
                  Borrar
                </button>
              </div>
            ))}
            {visibleMatches?.length === 0 && (
              <p className="text-center opacity-60 py-6 text-sm">Ningún partido coincide con la búsqueda.</p>
            )}
          </div>

          {!onlyDuplicates && !query.trim() && hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full text-xs font-bold py-2 mt-2 rounded-lg border disabled:opacity-40"
              style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
            >
              {loadingMore ? 'Cargando...' : 'Cargar más partidos'}
            </button>
          )}
        </>
      )}

      <EditMatchDialog
        match={editingMatch}
        currentUserId={currentUser.id}
        onSave={saveEdit}
        onCancel={() => setEditingMatch(null)}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        title="¿Borrar partido?"
        message={
          pendingDelete
            ? `¿Borrar el partido ${pendingDelete.team_a_name} ${pendingDelete.score_a}-${pendingDelete.score_b} ${pendingDelete.team_b_name}?`
            : ''
        }
        confirmLabel="Borrar"
        danger
        onConfirm={() => pendingDelete && remove(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmDialog
        open={confirmingBulkDelete}
        title="¿Borrar partidos seleccionados?"
        message={`Se van a borrar ${selected.size} partidos. No se puede deshacer.`}
        confirmLabel="Borrar"
        danger
        onConfirm={bulkDelete}
        onCancel={() => setConfirmingBulkDelete(false)}
      />
    </div>
  )
}

function TournamentsPanel({ currentUser }: { currentUser: User }) {
  const [tournaments, setTournaments] = useState<AdminTournament[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AdminTournament | null>(null)

  const load = () => {
    setError(null)
    fetch(`/api/admin/tournaments?requesterId=${encodeURIComponent(currentUser.id)}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<AdminTournament[]>
      })
      .then(setTournaments)
      .catch(() => setError('No se pudo cargar la lista de torneos.'))
  }

  useEffect(load, [currentUser.id])

  const remove = async (t: AdminTournament) => {
    setPendingDelete(null)
    setBusyId(t.id)
    try {
      const res = await fetch(
        `/api/admin/tournaments?id=${encodeURIComponent(t.id)}&requesterId=${encodeURIComponent(currentUser.id)}`,
        { method: 'DELETE' },
      )
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'No se pudo borrar.')
      } else {
        load()
      }
    } catch {
      setError('No se pudo conectar.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      {error && (
        <p className="text-sm text-center py-2" style={{ color: '#d9695f' }}>
          {error}
        </p>
      )}
      {tournaments === null && !error && <p className="text-center opacity-60 py-6">Cargando...</p>}
      {tournaments && tournaments.length === 0 && <p className="text-center opacity-60 py-6">No hay torneos.</p>}
      {tournaments && tournaments.length > 0 && (
        <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
          {tournaments.map((t) => (
            <div key={t.id} className="flex items-center gap-2 py-3">
              <TrophyIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--color-ember-500)' }} />
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-bold" style={{ color: 'var(--color-paper-100)' }}>
                  {t.name}
                </p>
                <p className="text-xs opacity-50 mt-0.5">
                  {t.format === 'eliminacion' ? 'Eliminación directa' : 'Todos contra todos'} ·{' '}
                  {t.status === 'en_curso' ? 'En curso' : 'Finalizado'} · {t.teams.length} equipos
                </p>
                <p className="text-xs opacity-50 mt-0.5">{formatDate(t.created_at)}</p>
              </div>
              <button
                type="button"
                onClick={() => setPendingDelete(t)}
                disabled={busyId === t.id}
                className="text-xs font-bold px-2 py-1.5 rounded-md border shrink-0 disabled:opacity-30"
                style={{ borderColor: '#8a3f38', color: '#d9695f' }}
              >
                Borrar
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="¿Borrar torneo?"
        message={pendingDelete ? `¿Borrar el torneo "${pendingDelete.name}"? No se puede deshacer.` : ''}
        confirmLabel="Borrar"
        danger
        onConfirm={() => pendingDelete && remove(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}

const ACTION_LABELS: Record<string, string> = {
  rename_user: 'Renombró a',
  delete_user: 'Borró a',
  merge_users: 'Fusionó a',
  set_admin: 'Cambió el rol de admin de',
  edit_match: 'Editó un partido de',
  delete_match: 'Borró un partido de',
  recompute_elo: 'Recalculó el Elo',
  delete_tournament: 'Borró el torneo',
}

function describeActivity(entry: AdminAuditEntry): string {
  const label = ACTION_LABELS[entry.action] ?? entry.action
  const d = entry.details
  switch (entry.action) {
    case 'rename_user':
      return `${label} "${d.oldName}" → "${d.newName}"`
    case 'delete_user':
    case 'merge_users':
      return `${label} "${d.name ?? d.fromName}"${d.intoName ? ` (pasó a "${d.intoName}")` : ''}`
    case 'set_admin':
      return `${label} "${d.name}": ${d.isAdmin ? 'ahora es admin' : 'ya no es admin'}`
    case 'edit_match': {
      const before = d.before as Record<string, unknown> | undefined
      const after = d.after as Record<string, unknown> | undefined
      return `${label} "${before?.teamAName}" vs "${before?.teamBName}" (${before?.scoreA}-${before?.scoreB} → ${after?.scoreA}-${after?.scoreB})`
    }
    case 'delete_match':
      return `${label} "${d.teamAName}" ${d.scoreA}-${d.scoreB} "${d.teamBName}"`
    case 'recompute_elo':
      return `${label}: ${d.matchesProcessed} partidos, ${d.playersUpdated} jugadores`
    case 'delete_tournament':
      return `${label} "${d.name}"`
    default:
      return label
  }
}

function ActivityPanel({ currentUser }: { currentUser: User }) {
  const [entries, setEntries] = useState<AdminAuditEntry[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = () => {
    setError(null)
    fetch(`/api/admin/matches?resource=activity&requesterId=${encodeURIComponent(currentUser.id)}`)
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json() as Promise<{ entries: AdminAuditEntry[]; hasMore: boolean }>
      })
      .then((data) => {
        setEntries(data.entries)
        setHasMore(data.hasMore)
      })
      .catch(() => setError('No se pudo cargar el registro de actividad.'))
  }

  useEffect(load, [currentUser.id])

  const loadMore = async () => {
    if (loadingMore || !entries) return
    setLoadingMore(true)
    try {
      const res = await fetch(
        `/api/admin/matches?resource=activity&requesterId=${encodeURIComponent(currentUser.id)}&offset=${entries.length}`,
      )
      if (!res.ok) throw new Error()
      const data = (await res.json()) as { entries: AdminAuditEntry[]; hasMore: boolean }
      setEntries((prev) => [...(prev ?? []), ...data.entries])
      setHasMore(data.hasMore)
    } catch {
      setError('No se pudo cargar más.')
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div>
      <p className="text-xs opacity-50 mb-2 px-1">Qué hizo cada administrador desde este panel.</p>
      {error && (
        <p className="text-sm text-center py-2" style={{ color: '#d9695f' }}>
          {error}
        </p>
      )}
      {entries === null && !error && <p className="text-center opacity-60 py-6">Cargando...</p>}
      {entries && entries.length === 0 && <p className="text-center opacity-60 py-6">Todavía no hay nada registrado.</p>}
      {entries && entries.length > 0 && (
        <>
          <div className="divide-y" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }}>
            {entries.map((entry) => (
              <div key={entry.id} className="py-3">
                <p className="text-sm" style={{ color: 'var(--color-paper-100)' }}>
                  <span className="font-bold" style={{ color: 'var(--color-ember-500)' }}>
                    {entry.actor_name ?? 'Alguien'}
                  </span>{' '}
                  {describeActivity(entry)}
                </p>
                <p className="text-xs opacity-50 mt-0.5">{formatDate(entry.created_at)}</p>
              </div>
            ))}
          </div>
          {hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full text-xs font-bold py-2 mt-2 rounded-lg border disabled:opacity-40"
              style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
            >
              {loadingMore ? 'Cargando...' : 'Cargar más'}
            </button>
          )}
        </>
      )}
    </div>
  )
}

// El recálculo normalmente se dispara solo (al crear/editar/borrar un
// partido, o al fusionar usuarios): este botón es para forzarlo a mano,
// por ejemplo la primera vez que se activa el Elo, para que todo el
// historial ya existente tenga su Elo sin esperar al próximo partido.
function RecomputeEloButton({ currentUser }: { currentUser: User }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [summary, setSummary] = useState<{ matchesProcessed: number; playersUpdated: number } | null>(null)

  const trigger = async () => {
    if (status === 'loading') return
    setStatus('loading')
    try {
      const res = await fetch('/api/admin/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterId: currentUser.id, action: 'recompute-elo' }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setSummary({ matchesProcessed: data.matchesProcessed, playersUpdated: data.playersUpdated })
      setStatus('done')
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="rounded-xl border p-3" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
      <button
        type="button"
        onClick={trigger}
        disabled={status === 'loading'}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border font-bold text-sm disabled:opacity-50"
        style={{ borderColor: 'var(--color-ember-600)', color: 'var(--color-ember-500)' }}
      >
        <RefreshIcon className="w-4 h-4" />
        {status === 'loading' ? 'Recalculando...' : 'Recalcular Elo ahora'}
      </button>
      {status === 'done' && summary && (
        <p className="text-xs opacity-60 text-center mt-2">
          Listo: {summary.matchesProcessed} partidos, {summary.playersUpdated} jugadores actualizados.
        </p>
      )}
      {status === 'error' && (
        <p className="text-xs text-center mt-2" style={{ color: '#d9695f' }}>
          No se pudo recalcular. Probá de nuevo.
        </p>
      )}
    </div>
  )
}

type AdminSection = 'users' | 'matches' | 'tournaments' | 'activity'

export function AdminScreen({
  currentUser,
  onBack,
  onOpenKak,
}: {
  currentUser: User
  onBack: () => void
  onOpenKak?: () => void
}) {
  useScrollToTop()
  const [section, setSection] = useState<AdminSection>('users')
  const [previewSeason, setPreviewSeason] = useState(false)

  // Vista previa de la temporada en curso, solo para admin: el mismo
  // resumen real (con los datos de ahora mismo), para poder chequear que
  // todo esté bien ANTES de que cierre de verdad el 1° de enero. A todos
  // los demás, /api/leaderboard?seasons=1 les sigue ocultando el año en
  // curso (ver api/leaderboard.ts): esto no cambia esa regla, solo le da
  // al admin una ventana para mirarlo de antemano.
  if (previewSeason) {
    return (
      <SeasonRecapScreen year={new Date().getFullYear()} currentUser={currentUser} onBack={() => setPreviewSeason(false)} />
    )
  }

  const SECTIONS: { id: AdminSection; label: string }[] = [
    { id: 'users', label: 'Usuarios' },
    { id: 'matches', label: 'Partidos' },
    { id: 'tournaments', label: 'Torneos' },
    { id: 'activity', label: 'Actividad' },
  ]

  return (
    <div className="screen-fill flex flex-col gap-4">
      <ScreenHeader title="Administrar" onBack={onBack} />

      <div>
        <p className="text-xs font-bold uppercase tracking-wide opacity-50 pl-1 mb-2.5">Herramientas</p>
        <div className="flex flex-col gap-2">
          <RecomputeEloButton currentUser={currentUser} />

          <button
            type="button"
            onClick={() => setPreviewSeason(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border font-bold text-sm"
            style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
          >
            <CalendarIcon className="w-4 h-4" />
            Vista previa: Temporada {new Date().getFullYear()} (en curso)
          </button>

          {onOpenKak && (
            <button
              type="button"
              onClick={onOpenKak}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border font-bold text-sm"
              style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
            >
              <ChatIcon className="w-4 h-4" />
              Probar Kak
              <BetaBadge />
            </button>
          )}
        </div>
      </div>

      <div className="border-t" style={{ borderColor: 'rgba(203, 170, 106, 0.15)' }} />

      <div className="grid grid-cols-2 gap-2">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className="py-2 rounded-lg font-bold border text-sm"
            style={{
              borderColor: section === s.id ? 'var(--color-ember-600)' : 'var(--color-wood-600)',
              color: section === s.id ? 'var(--color-ember-500)' : 'var(--color-paper-100)',
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="flex-1 flex flex-col min-h-0" style={{ justifyContent: 'safe center' }}>
        {section === 'users' && <UsersPanel currentUser={currentUser} />}
        {section === 'matches' && <MatchesPanel currentUser={currentUser} />}
        {section === 'tournaments' && <TournamentsPanel currentUser={currentUser} />}
        {section === 'activity' && <ActivityPanel currentUser={currentUser} />}
      </div>
    </div>
  )
}
