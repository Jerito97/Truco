import { useCallback, useEffect, useRef, useState } from 'react'

const TUTORIALS_KEY = 'la-mesa-tutorials-v1'

export type TutorialKind = 'admin' | 'member'
export type OnboardingMode = 'admin-then-member' | 'member' | 'admin'

interface SeenFlags {
  admin: boolean
  member: boolean
}

function loadSeen(): Record<string, SeenFlags> {
  try {
    const raw = localStorage.getItem(TUTORIALS_KEY)
    return raw ? (JSON.parse(raw) as Record<string, SeenFlags>) : {}
  } catch {
    return {}
  }
}

// Lleva, por grupo (en este dispositivo), si ya se vio el tutorial de admin
// y/o el de miembro, y dispara solo el de admin cuando nota que alguien pasó
// de no-admin a admin en el grupo actual (lo haya desbloqueado él mismo acá
// o lo haya nombrado otro admin desde otro dispositivo — ver
// refreshAdminStatus en useSession).
export function useGroupTutorial(groupId: string | null, isAdmin: boolean) {
  const [seen, setSeen] = useState<Record<string, SeenFlags>>(() => loadSeen())
  const [onboarding, setOnboarding] = useState<OnboardingMode | null>(null)
  const prevAdminByGroup = useRef<Record<string, boolean>>({})

  useEffect(() => {
    try {
      localStorage.setItem(TUTORIALS_KEY, JSON.stringify(seen))
    } catch {
      // localStorage lleno o bloqueado: el tutorial puede volver a aparecer
      // en la próxima visita, no es grave.
    }
  }, [seen])

  useEffect(() => {
    if (!groupId) return
    const prev = prevAdminByGroup.current[groupId]
    prevAdminByGroup.current[groupId] = isAdmin
    const alreadySeenAdmin = seen[groupId]?.admin ?? false
    if (prev === false && isAdmin && !alreadySeenAdmin) {
      setOnboarding('admin')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, isAdmin])

  const markSeen = useCallback((groupIdToMark: string, kinds: TutorialKind[]) => {
    setSeen((prev) => {
      const current = prev[groupIdToMark] ?? { admin: false, member: false }
      const next = { ...current }
      for (const kind of kinds) next[kind] = true
      return { ...prev, [groupIdToMark]: next }
    })
  }, [])

  // Lo llama App.tsx apenas se termina de crear o de unirse a un grupo, para
  // arrancar el tutorial correspondiente de una.
  const startOnboarding = useCallback((mode: OnboardingMode) => {
    setOnboarding(mode)
  }, [])

  const finishOnboarding = useCallback(
    (groupIdToMark: string, mode: OnboardingMode) => {
      markSeen(groupIdToMark, mode === 'admin-then-member' ? ['admin', 'member'] : [mode])
      setOnboarding(null)
    },
    [markSeen],
  )

  return { onboarding, startOnboarding, finishOnboarding }
}
