import { useMemo, useState } from 'react'
import type { Pairing, User } from '../types'
import { ChevronRightIcon, PeopleIcon } from './icons'
import { TeamPicker } from './TeamPicker'
import { ScreenHeader } from './ScreenHeader'

const TEAM_SIZE_OPTIONS = [1, 2, 3] as const

function TeamCard({
  name,
  onNameChange,
  placeholder,
  ids,
  teamSize,
  nameOf,
  onOpen,
}: {
  // null: 1 vs 1 no tiene "nombre de equipo" propio (es un jugador solo,
  // ver el comentario en MatchSetup más abajo) — se oculta el campo en vez
  // de mostrar un input editable que no representa nada real.
  name: string | null
  onNameChange: (v: string) => void
  placeholder: string
  ids: string[]
  teamSize: number
  nameOf: (id: string) => string
  onOpen: () => void
}) {
  return (
    <div className="rounded-2xl border px-4 py-4" style={{ borderColor: 'rgba(203, 170, 106, 0.3)' }}>
      {name !== null && (
        <input
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={placeholder}
          className="font-poster text-lg bg-transparent outline-none w-full mb-3"
          style={{ color: 'var(--color-paper-50)' }}
        />
      )}
      <button type="button" onClick={onOpen} className="w-full flex items-center gap-3 text-left">
        <PeopleIcon className="w-6 h-6 shrink-0" style={{ color: 'var(--color-ember-500)' }} />
        <div className="flex-1 min-w-0">
          <p className="text-sm truncate" style={{ color: 'var(--color-paper-100)' }}>
            {ids.length === 0 ? (teamSize === 1 ? 'Elegir jugador' : 'Elegir jugadores') : ids.map(nameOf).join(', ')}
          </p>
          {teamSize > 1 && <p className="text-xs opacity-50">{ids.length}/{teamSize} seleccionados</p>}
        </div>
        <ChevronRightIcon className="w-5 h-5 shrink-0 opacity-40" style={{ color: 'var(--color-paper-100)' }} />
      </button>
    </div>
  )
}

export function MatchSetup({
  currentUser,
  onStart,
  onBack,
}: {
  currentUser: User
  onStart: (setup: {
    teamAName: string
    teamBName: string
    teamAPlayerIds: string[]
    teamBPlayerIds: string[]
    teamAPlayerNames: string[]
    teamBPlayerNames: string[]
    pairings: Pairing[]
  }) => void
  onBack: () => void
}) {
  const [teamSize, setTeamSize] = useState(3)
  const [teamAName, setTeamAName] = useState('Nosotros')
  const [teamBName, setTeamBName] = useState('Ellos')
  const [teamAIds, setTeamAIds] = useState<string[]>([])
  const [teamBIds, setTeamBIds] = useState<string[]>([])
  const [pairing, setPairing] = useState<string[]>([])
  const [known, setKnown] = useState<Record<string, string>>({ [currentUser.id]: currentUser.name })
  const [view, setView] = useState<'hub' | 'pickA' | 'pickB'>('hub')

  const changeTeamSize = (size: number) => {
    if (size === teamSize) return
    setTeamSize(size)
    setTeamAIds([])
    setTeamBIds([])
    setPairing([])
  }

  const nameOf = (id: string) => known[id] ?? '?'
  const ready = teamAIds.length === teamSize && teamBIds.length === teamSize

  // En 1 vs 1 no hay "equipo": es un jugador solo contra otro, así que
  // "Nosotros"/"Ellos" (o cualquier nombre inventado) no representa nada
  // real — el nombre que de verdad importa ahí es el del jugador elegido.
  const effectiveTeamAName = teamSize === 1 ? (teamAIds[0] ? nameOf(teamAIds[0]) : '') : teamAName
  const effectiveTeamBName = teamSize === 1 ? (teamBIds[0] ? nameOf(teamBIds[0]) : '') : teamBName

  const effectivePairing = useMemo(() => {
    if (!ready) return []
    if (pairing.length === teamSize && pairing.every((id) => teamBIds.includes(id))) return pairing
    return teamBIds
  }, [ready, pairing, teamBIds, teamSize])

  const setPairSlot = (slotIndex: number, newBId: string) => {
    const current = effectivePairing.slice()
    const swapWith = current.indexOf(newBId)
    const old = current[slotIndex]
    current[slotIndex] = newBId
    if (swapWith !== -1) current[swapWith] = old
    setPairing(current)
  }

  const canStart = ready && effectiveTeamAName.trim() && effectiveTeamBName.trim()

  const handleStart = () => {
    if (!canStart) return
    const pairings: Pairing[] = teamAIds.map((aId, i) => ({
      teamAPlayerId: aId,
      teamAPlayerName: nameOf(aId),
      teamBPlayerId: effectivePairing[i],
      teamBPlayerName: nameOf(effectivePairing[i]),
    }))
    onStart({
      teamAName: effectiveTeamAName,
      teamBName: effectiveTeamBName,
      teamAPlayerIds: teamAIds,
      teamBPlayerIds: teamBIds,
      teamAPlayerNames: teamAIds.map(nameOf),
      teamBPlayerNames: teamBIds.map(nameOf),
      pairings,
    })
  }

  if (view === 'pickA') {
    return (
      <TeamPicker
        title={teamSize === 1 ? 'Elegir jugador' : teamAName || 'Nosotros'}
        teamSize={teamSize}
        initialSelectedIds={teamAIds}
        excludeIds={teamBIds}
        knownNames={known}
        currentUserId={currentUser.id}
        onBack={() => setView('hub')}
        onConfirm={(ids, names) => {
          setTeamAIds(ids)
          setKnown((k) => ({ ...k, ...names }))
          setView('hub')
        }}
      />
    )
  }

  if (view === 'pickB') {
    return (
      <TeamPicker
        title={teamSize === 1 ? 'Elegir rival' : teamBName || 'Ellos'}
        teamSize={teamSize}
        initialSelectedIds={teamBIds}
        excludeIds={teamAIds}
        knownNames={known}
        currentUserId={currentUser.id}
        onBack={() => setView('hub')}
        onConfirm={(ids, names) => {
          setTeamBIds(ids)
          setKnown((k) => ({ ...k, ...names }))
          setView('hub')
        }}
      />
    )
  }

  return (
    <div className="screen-fill flex flex-col">
      <ScreenHeader title="Armar partido" onBack={onBack} />

      <div className="flex-1 flex flex-col justify-center gap-4 min-h-0">
        <div className="grid grid-cols-3 gap-2">
          {TEAM_SIZE_OPTIONS.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => changeTeamSize(size)}
              className="py-2 rounded-lg font-bold border text-sm"
              style={{
                borderColor: teamSize === size ? 'var(--color-ember-600)' : 'var(--color-wood-600)',
                color: teamSize === size ? 'var(--color-ember-500)' : 'var(--color-paper-100)',
              }}
            >
              {size} vs {size}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <TeamCard
            name={teamSize === 1 ? null : teamAName}
            onNameChange={setTeamAName}
            placeholder="Nosotros"
            ids={teamAIds}
            teamSize={teamSize}
            nameOf={nameOf}
            onOpen={() => setView('pickA')}
          />
          <TeamCard
            name={teamSize === 1 ? null : teamBName}
            onNameChange={setTeamBName}
            placeholder="Ellos"
            ids={teamBIds}
            teamSize={teamSize}
            nameOf={nameOf}
            onOpen={() => setView('pickB')}
          />
        </div>

        {ready && teamSize === 3 && (
          <div className="rounded-2xl p-4 sm:p-5 border" style={{ borderColor: 'rgba(203, 170, 106, 0.25)' }}>
            <h2 className="font-poster text-xl mb-1" style={{ color: 'var(--color-paper-50)' }}>
              Parejas para pica-pica
            </h2>
            <p className="text-sm opacity-70 mb-3">Quién enfrenta a quién si se juega pica-pica.</p>
            <div className="space-y-2">
              {teamAIds.map((aId, i) => (
                <div key={aId} className="flex items-center gap-2">
                  <span className="flex-1 truncate font-bold" style={{ color: 'var(--color-paper-100)' }}>
                    {nameOf(aId)}
                  </span>
                  <span className="opacity-50">vs</span>
                  <select
                    value={effectivePairing[i]}
                    onChange={(e) => setPairSlot(i, e.target.value)}
                    className="flex-1 rounded-md px-2 py-1.5 border"
                    style={{
                      borderColor: 'rgba(203, 170, 106, 0.35)',
                      backgroundColor: 'rgba(0,0,0,0.2)',
                      color: 'var(--color-paper-50)',
                    }}
                  >
                    {teamBIds.map((bId) => (
                      <option key={bId} value={bId} style={{ color: 'black' }}>
                        {nameOf(bId)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleStart}
          disabled={!canStart}
          className="w-full py-3 rounded-xl font-poster text-xl tracking-wide border-2 disabled:opacity-30"
          style={{
            borderColor: 'var(--color-ember-600)',
            backgroundColor: 'var(--color-rojo-600)',
            color: 'var(--color-paper-50)',
          }}
        >
          Empezar partido
        </button>
      </div>
    </div>
  )
}
