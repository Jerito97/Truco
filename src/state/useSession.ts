import { useCallback, useEffect, useRef, useState } from 'react'
import type { Group, GroupMembership, User } from '../types'
import { hasMatchInProgress } from './useAppState'

// Pre multi-grupo: un solo usuario por dispositivo. Se sigue leyendo (nunca
// escribiendo) para migrar solo, sin pedirle nada a nadie, a quien ya tenía
// una sesión de antes de que existieran los grupos.
const LEGACY_SESSION_KEY = 'la-mesa-session-v1'

const MEMBERSHIPS_KEY = 'la-mesa-memberships-v1'
const CURRENT_GROUP_KEY = 'la-mesa-current-group-v1'

function loadLegacyUser(): User | null {
  try {
    const raw = localStorage.getItem(LEGACY_SESSION_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

function loadMemberships(): GroupMembership[] {
  try {
    const raw = localStorage.getItem(MEMBERSHIPS_KEY)
    return raw ? (JSON.parse(raw) as GroupMembership[]) : []
  } catch {
    return []
  }
}

function loadCurrentGroupId(): string | null {
  try {
    return localStorage.getItem(CURRENT_GROUP_KEY)
  } catch {
    return null
  }
}

async function readJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok) throw new Error(data?.error ?? 'No se pudo conectar. Probá de nuevo.')
  return data as T
}

export function useSession() {
  const [memberships, setMemberships] = useState<GroupMembership[]>(() => loadMemberships())
  const [currentGroupId, setCurrentGroupId] = useState<string | null>(() => loadCurrentGroupId())
  const [migratingLegacy, setMigratingLegacy] = useState(false)
  // Grupo al que este celular entró solo porque pasaron un partido ahí.
  const [movedIntoGroupId, setMovedIntoGroupId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Migración automática de una sesión de antes de que existieran los
  // grupos: ese dispositivo solo tenía un User guardado, sin saber de
  // ningún grupo. Se resuelve a qué grupo pertenece (hoy, siempre
  // "Google", ver la migración en ensureSchema.ts) y se arma la membership
  // sola, sin pedirle nada a quien ya estaba usando la app.
  useEffect(() => {
    if (memberships.length > 0) return
    const legacyUser = loadLegacyUser()
    if (!legacyUser) return
    setMigratingLegacy(true)
    fetch(`/api/groups?userId=${legacyUser.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<Group>) : Promise.reject()))
      .then((group) => {
        setMemberships([{ group, user: legacyUser }])
        setCurrentGroupId(group.id)
      })
      .catch(() => {
        // Si falla (por ejemplo el usuario ya no existe), no migra nada: la
        // pantalla de entrada vuelve a pedir crear o unirse a un grupo.
      })
      .finally(() => setMigratingLegacy(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(MEMBERSHIPS_KEY, JSON.stringify(memberships))
    } catch {
      // localStorage lleno o bloqueado: nada que hacer, la sesión sigue en
      // memoria para esta pestaña.
    }
  }, [memberships])

  useEffect(() => {
    try {
      if (currentGroupId) localStorage.setItem(CURRENT_GROUP_KEY, currentGroupId)
      else localStorage.removeItem(CURRENT_GROUP_KEY)
    } catch {
      // ídem arriba.
    }
  }, [currentGroupId])

  const currentMembership = memberships.find((m) => m.group.id === currentGroupId) ?? memberships[0] ?? null
  const user = currentMembership?.user ?? null
  const currentGroup = currentMembership?.group ?? null

  // Si el puntero a "grupo actual" queda apuntando a algo que ya no está
  // (se salió/lo echaron), cae solo al primero que quede.
  useEffect(() => {
    if (memberships.length === 0) {
      if (currentGroupId !== null) setCurrentGroupId(null)
      return
    }
    if (!memberships.some((m) => m.group.id === currentGroupId)) {
      setCurrentGroupId(memberships[0].group.id)
    }
  }, [memberships, currentGroupId])

  // Si un super admin borra un grupo (ver SuperAdminScreen), ese borrado es
  // solo del lado del servidor: el dispositivo de quien estaba adentro (por
  // ejemplo, quien lo borró, si lo había estado probando) sigue teniendo esa
  // membership guardada en localStorage y seguiría viéndola en "Cambiar de
  // grupo" para siempre. Al abrir la app, se valida cada membership contra
  // el servidor (si el usuario ya no existe, es que el grupo que lo tenía
  // fue borrado) y se descartan en silencio las que quedaron huérfanas.
  //
  // La misma consulta avisa si a alguien lo pasaron de grupo (ver
  // api/_lib/moveMatch.ts): si se fue, se corrige el grupo guardado; si está
  // en los dos, se suma el nuevo y se entra directo ahí esa primera vez.
  const validatedStaleRef = useRef(false)
  useEffect(() => {
    if (validatedStaleRef.current || memberships.length === 0) return
    validatedStaleRef.current = true
    let cancelled = false
    ;(async () => {
      const movedTo: GroupMembership[] = []
      const alive = await Promise.all(
        memberships.map(async (m) => {
          try {
            const res = await fetch(`/api/users/${m.user.id}`)
            if (res.status === 404) return null
            if (!res.ok) return m
            const data = (await res.json()) as { group?: Group | null; movedTo?: GroupMembership | null }
            if (data.movedTo) movedTo.push(data.movedTo)
            return data.group && data.group.id !== m.group.id ? { ...m, group: data.group } : m
          } catch {
            return m // sin red: no se descarta, se reintenta la próxima vez que se abra la app
          }
        }),
      )
      if (cancelled) return
      const survivors = alive.filter((m): m is GroupMembership => m !== null)
      const added = movedTo.find((n) => !survivors.some((m) => m.group.id === n.group.id))
      if (added && !hasMatchInProgress()) {
        setMemberships([...survivors, added])
        setCurrentGroupId(added.group.id)
        setMovedIntoGroupId(added.group.id)
        return
      }
      const changed = survivors.length !== memberships.length || survivors.some((m, i) => m !== memberships[i])
      if (!changed) return
      setMemberships(survivors)
      const currentIndex = alive.findIndex((_, i) => memberships[i].group.id === currentGroupId)
      const current = alive[currentIndex]
      if (current) setCurrentGroupId(current.group.id)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberships])

  const addMembership = useCallback((membership: GroupMembership) => {
    setMemberships((prev) => [...prev.filter((m) => m.group.id !== membership.group.id), membership])
    setCurrentGroupId(membership.group.id)
  }, [])

  const createGroup = useCallback(
    async (
      groupName: string,
      emoji: string,
      color: string,
      creatorName: string,
    ): Promise<{ error: string | null; inviteCode?: string; inviteCodeExpiresAt?: string }> => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch('/api/groups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'create', name: groupName, emoji, color, creatorName }),
        })
        const data = await readJsonOrThrow<{
          group: Group & { inviteCode: string; inviteCodeExpiresAt: string }
          user: User
        }>(res)
        addMembership({ group: data.group, user: data.user })
        return { error: null, inviteCode: data.group.inviteCode, inviteCodeExpiresAt: data.group.inviteCodeExpiresAt }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Error desconocido'
        setError(msg)
        return { error: msg }
      } finally {
        setLoading(false)
      }
    },
    [addMembership],
  )

  // Paso 1 de "unirme": solo mira el código (sin crear ni elegir nada
  // todavía), para la pantalla de confirmación ("Te estás uniendo a...").
  const lookupInviteCode = useCallback(
    async (code: string): Promise<{ group: Group; createdByName: string | null; members: { id: string; name: string }[] } | string> => {
      try {
        const res = await fetch(`/api/groups?code=${encodeURIComponent(code.trim().toUpperCase())}`)
        const data = await readJsonOrThrow<{
          id: string
          name: string
          emoji: string | null
          color: string | null
          createdByName: string | null
          members: { id: string; name: string }[]
        }>(res)
        return {
          group: { id: data.id, name: data.name, emoji: data.emoji, color: data.color },
          createdByName: data.createdByName,
          members: data.members,
        }
      } catch (e) {
        return e instanceof Error ? e.message : 'Error desconocido'
      }
    },
    [],
  )

  // Paso 2: ya confirmada la pantalla anterior, unirse de verdad eligiendo
  // un usuario existente del grupo o creando uno nuevo.
  const joinGroup = useCallback(
    async (code: string, pick: { existingUserId: string } | { newUserName: string }): Promise<string | null> => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch('/api/groups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'join', code: code.trim().toUpperCase(), ...pick }),
        })
        const data = await readJsonOrThrow<{ group: Group; user: User }>(res)
        addMembership({ group: data.group, user: data.user })
        return null
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Error desconocido'
        setError(msg)
        return msg
      } finally {
        setLoading(false)
      }
    },
    [addMembership],
  )

  const switchGroup = useCallback((groupId: string) => {
    setCurrentGroupId(groupId)
  }, [])

  // Salir de este grupo puntual (no cierra sesión en los demás). El propio
  // servidor rechaza esto si sos el único admin (ver api/groups.ts).
  const leaveCurrentGroup = useCallback(async (): Promise<string | null> => {
    if (!user || !currentGroup) return 'No hay sesión activa'
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'leave', requesterId: user.id }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        return data?.error ?? 'No se pudo salir del grupo'
      }
      setMemberships((prev) => prev.filter((m) => m.group.id !== currentGroup.id))
      return null
    } catch {
      return 'No se pudo conectar. Revisá la conexión.'
    }
  }, [user, currentGroup])

  // Cierra sesión del dispositivo entero (todos los grupos), igual que el
  // logout de antes de que existieran los grupos.
  const logout = useCallback(() => {
    setMemberships([])
    setCurrentGroupId(null)
    try {
      localStorage.removeItem(LEGACY_SESSION_KEY)
    } catch {
      // nada que hacer.
    }
  }, [])

  const unlockAdmin = useCallback(
    async (code: string): Promise<string | null> => {
      if (!user) return 'No hay sesión activa'
      try {
        const res = await fetch('/api/groups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'unlock_legacy_admin', userId: user.id, code }),
        })
        const data = (await res.json()) as { error?: string; is_admin?: boolean }
        if (!res.ok) return data.error ?? 'No se pudo desbloquear'
        setMemberships((prev) =>
          prev.map((m) => (m.group.id === currentGroupId ? { ...m, user: { ...m.user, is_admin: true } } : m)),
        )
        return null
      } catch {
        return 'No se pudo conectar. Revisá la conexión.'
      }
    },
    [user, currentGroupId],
  )

  // El panel de admin (cambiar nombre/emoji/color del grupo) llama esto
  // después de guardar en el servidor, para que el encabezado y "Mis
  // grupos" reflejen el cambio sin esperar a la próxima vez que se abra la
  // app.
  const updateCurrentGroupInfo = useCallback(
    (patch: Partial<Group>) => {
      setMemberships((prev) =>
        prev.map((m) => (m.group.id === currentGroupId ? { ...m, group: { ...m.group, ...patch } } : m)),
      )
    },
    [currentGroupId],
  )

  // Si a alguien lo nombraron admin desde OTRO dispositivo (ej. otro admin lo
  // promovió desde el panel), este dispositivo no se entera solo: no hay
  // sesión en vivo ni notificaciones push. App.tsx llama esto al entrar o al
  // cambiar de grupo para refrescar el dato contra el servidor — así, si
  // cambió, el tutorial de admin (ver useGroupTutorial) se puede disparar
  // igual que si lo hubiera desbloqueado con el código legacy en este mismo
  // dispositivo.
  const refreshAdminStatus = useCallback(async () => {
    if (!user) return
    try {
      const res = await fetch(`/api/users/${user.id}`)
      if (!res.ok) return
      const data = (await res.json()) as { is_admin?: boolean; is_super_admin?: boolean }
      const patch: Partial<User> = {}
      if (typeof data.is_admin === 'boolean' && data.is_admin !== user.is_admin) patch.is_admin = data.is_admin
      if (typeof data.is_super_admin === 'boolean' && data.is_super_admin !== user.is_super_admin) {
        patch.is_super_admin = data.is_super_admin
      }
      if (Object.keys(patch).length > 0) {
        setMemberships((prev) =>
          prev.map((m) => (m.group.id === currentGroupId ? { ...m, user: { ...m.user, ...patch } } : m)),
        )
      }
    } catch {
      // Sin red: se reintenta la próxima vez que se llame a esto.
    }
  }, [user, currentGroupId])

  const renameSelf = useCallback(
    async (name: string): Promise<string | null> => {
      if (!user) return 'No hay sesión activa'
      try {
        const res = await fetch(`/api/users/${user.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requesterId: user.id, name }),
        })
        const data = (await res.json()) as { error?: string; name?: string }
        if (!res.ok) return data.error ?? 'No se pudo renombrar'
        setMemberships((prev) =>
          prev.map((m) => (m.group.id === currentGroupId ? { ...m, user: { ...m.user, name: data.name ?? name } } : m)),
        )
        return null
      } catch {
        return 'No se pudo conectar. Revisá la conexión.'
      }
    },
    [user, currentGroupId],
  )

  return {
    user,
    currentGroup,
    memberships,
    loading,
    migratingLegacy,
    movedIntoGroupId,
    error,
    createGroup,
    lookupInviteCode,
    joinGroup,
    switchGroup,
    leaveCurrentGroup,
    logout,
    unlockAdmin,
    renameSelf,
    updateCurrentGroupInfo,
    refreshAdminStatus,
  }
}
