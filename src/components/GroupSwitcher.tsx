import { useState } from 'react'
import type { Group, GroupMembership } from '../types'
import { GroupEntryGate } from './GroupEntryGate'
import { ScreenHeader } from './ScreenHeader'
import { ChevronRightIcon } from './icons'

// Encabezado chico con el grupo actual, visible arriba de toda la app: al
// tocarlo abre la lista de "mis grupos" (ver GroupSwitcherScreen) para
// cambiar, unirse a otro o crear uno nuevo.
export function GroupHeaderButton({ group, onClick }: { group: Group; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-center gap-1.5 py-1.5 -mt-2 mb-1"
    >
      <span className="font-poster text-sm" style={{ color: 'var(--color-paper-100)' }}>
        {group.name}
      </span>
      <ChevronRightIcon className="w-3 h-3 rotate-90 opacity-50" style={{ color: 'var(--color-paper-100)' }} />
    </button>
  )
}

type View = { kind: 'list' } | { kind: 'create' } | { kind: 'join' }

export function GroupSwitcherScreen({
  memberships,
  currentGroupId,
  loading,
  error,
  onSwitch,
  onCreateGroup,
  onLookupCode,
  onJoinGroup,
  onGroupCreated,
  onBack,
}: {
  memberships: GroupMembership[]
  currentGroupId: string | null
  loading: boolean
  error: string | null
  onSwitch: (groupId: string) => void
  onCreateGroup: (
    name: string,
    emoji: string,
    color: string,
    creatorName: string,
  ) => Promise<{ error: string | null; inviteCode?: string; inviteCodeExpiresAt?: string }>
  onLookupCode: (code: string) => Promise<{ group: Group; createdByName: string | null; members: { id: string; name: string }[] } | string>
  onJoinGroup: (code: string, pick: { existingUserId: string } | { newUserName: string }) => Promise<string | null>
  onGroupCreated: (info: { groupName: string; emoji: string; inviteCode: string }) => void
  onBack: () => void
}) {
  const [view, setView] = useState<View>({ kind: 'list' })
  // El nombre de la membership MÁS VIEJA de este dispositivo (no la del
  // grupo activo ahora mismo), para sugerirlo de entrada al cargar un
  // jugador nuevo en el grupo que está por crear o unirse. Si usara el
  // grupo actual, alguien que va saltando entre varios grupos (ej. probando
  // cosas) terminaría viendo sugerido el nombre del último grupo de paso en
  // vez de su identidad real y estable en este dispositivo.
  const suggestedName = memberships[0]?.user.name

  if (view.kind === 'create' || view.kind === 'join') {
    return (
      <div className="screen-fill">
        <GroupEntryGate
          loading={loading}
          error={error}
          migratingLegacy={false}
          initialStep={view.kind === 'create' ? 'create' : 'join-code'}
          suggestedName={suggestedName}
          onExit={() => setView({ kind: 'list' })}
          onCreateGroup={onCreateGroup}
          onLookupCode={onLookupCode}
          onGroupCreated={onGroupCreated}
          onJoinGroup={async (code, pick) => {
            const err = await onJoinGroup(code, pick)
            if (!err) onBack()
            return err
          }}
        />
      </div>
    )
  }

  return (
    <div className="screen-fill flex flex-col gap-4">
      <ScreenHeader title="Mis grupos" onBack={onBack} />

      <div className="space-y-2">
        {memberships.map((m) => (
          <button
            key={m.group.id}
            type="button"
            onClick={() => {
              onSwitch(m.group.id)
              onBack()
            }}
            className="w-full flex items-center gap-3 rounded-2xl border p-3.5 text-left"
            style={{
              borderColor: m.group.id === currentGroupId ? 'var(--color-ember-500)' : 'rgba(203, 170, 106, 0.25)',
              backgroundColor: 'rgba(203, 170, 106, 0.04)',
            }}
          >
            <span className="text-xl shrink-0">{m.group.emoji}</span>
            <div className="flex-1 min-w-0">
              <p className="font-bold truncate" style={{ color: 'var(--color-paper-50)' }}>
                {m.group.name}
              </p>
              <p className="text-xs opacity-60 truncate">{m.user.name}</p>
            </div>
            {m.group.id === currentGroupId && (
              <span className="text-lg shrink-0" style={{ color: 'var(--color-ember-500)' }}>
                ✓
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="space-y-2 mt-auto">
        <button
          type="button"
          onClick={() => setView({ kind: 'join' })}
          className="w-full py-2.5 rounded-xl font-bold border"
          style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
        >
          Unirme a otro grupo
        </button>
        <button
          type="button"
          onClick={() => setView({ kind: 'create' })}
          className="w-full py-2.5 rounded-xl font-bold border"
          style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
        >
          Crear grupo
        </button>
      </div>
    </div>
  )
}
