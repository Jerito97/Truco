import { useState } from 'react'
import type { Group } from '../types'
import { BackIcon, ShareIcon } from './icons'

// Exportados para que el panel de admin (cambiar nombre/emoji del grupo)
// ofrezca exactamente las mismas opciones que al crear uno.
export const EMOJI_OPTIONS = ['🎴', '🃏', '🔥', '🏆', '🎲', '♠️', '♥️', '🍻']
export const COLOR_OPTIONS = ['#c9a227', '#c9493a', '#4a9c74', '#3987e5', '#a6342f', '#8a5fb3']

type JoinLookup = { group: Group; createdByName: string | null; members: { id: string; name: string }[] }

type Step =
  | { kind: 'choice' }
  | { kind: 'create' }
  | { kind: 'join-code' }
  | { kind: 'join-confirm'; lookup: JoinLookup; code: string }

function inputStyle() {
  return {
    borderColor: 'rgba(203, 170, 106, 0.35)',
    backgroundColor: 'rgba(0,0,0,0.2)',
    color: 'var(--color-paper-50)',
  }
}

function PrimaryButton({
  children,
  onClick,
  disabled,
}: {
  children: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full py-3 rounded-xl font-poster text-xl tracking-[0.1em] uppercase border-2 disabled:opacity-40"
      style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
    >
      {children}
    </button>
  )
}

function SecondaryButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full py-2.5 rounded-xl font-bold border"
      style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
    >
      {children}
    </button>
  )
}

function StepHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="relative w-full max-w-xs flex items-center justify-center mb-6">
      <button type="button" onClick={onBack} aria-label="Volver" className="absolute left-0">
        <BackIcon className="w-5 h-5" style={{ color: 'var(--color-paper-100)' }} />
      </button>
      <h2 className="font-poster text-xl" style={{ color: 'var(--color-paper-50)' }}>
        {title}
      </h2>
    </div>
  )
}

export function GroupEntryGate({
  loading,
  error,
  migratingLegacy,
  initialCode,
  initialStep,
  suggestedName,
  onExit,
  onCreateGroup,
  onLookupCode,
  onJoinGroup,
  onGroupCreated,
}: {
  loading: boolean
  error: string | null
  migratingLegacy: boolean
  initialCode?: string
  // Para cuando ya se eligió "crear" o "unirme" afuera (ver GroupSwitcher:
  // sus propios botones "Crear grupo"/"Unirme a otro grupo"), así no se
  // repite la pantalla de elegir entre las dos opciones. Sin esto, arranca
  // en la pantalla de elegir (uso de cuando todavía no hay ninguna sesión).
  initialStep?: 'create' | 'join-code'
  // Nombre para sugerir como punto de partida al cargar un jugador nuevo
  // (el que ya usa en otro grupo en este dispositivo): ahorra tipearlo de
  // nuevo, pero se puede cambiar.
  suggestedName?: string
  // Solo tiene efecto junto con initialStep: "volver" desde ese primer paso
  // sale del todo en vez de ir a la pantalla de elegir (que ni se muestra).
  onExit?: () => void
  onCreateGroup: (
    name: string,
    emoji: string,
    color: string,
    creatorName: string,
  ) => Promise<{ error: string | null; inviteCode?: string; inviteCodeExpiresAt?: string }>
  onLookupCode: (code: string) => Promise<JoinLookup | string>
  onJoinGroup: (code: string, pick: { existingUserId: string } | { newUserName: string }) => Promise<string | null>
  // Se dispara apenas el grupo queda creado (el usuario ya pasa a estar
  // adentro, así que quien nos usa puede desmontarnos en cualquier momento):
  // quien nos use se encarga de mostrar la pantalla del código después,
  // nosotros no la mostramos acá.
  onGroupCreated: (info: { groupName: string; emoji: string; inviteCode: string }) => void
}) {
  const [step, setStep] = useState<Step>(() => (initialStep ? { kind: initialStep } : { kind: 'choice' }))
  const backFromInitial = () => (initialStep ? onExit?.() : setStep({ kind: 'choice' }))

  if (migratingLegacy) {
    return (
      <div className="min-h-full flex flex-col items-center justify-center px-8 text-center">
        <img src="/logo.webp" alt="Osobuco" className="w-48 h-48 mb-6" />
        <p className="opacity-60">Entrando...</p>
      </div>
    )
  }

  if (step.kind === 'choice') {
    return (
      <div className="min-h-full flex flex-col items-center justify-center px-8 text-center">
        <img src="/logo.webp" alt="Osobuco" className="w-48 h-48 mb-6" />
        <p className="mb-8 opacity-70">
          Llevá la cuenta.
          <br />
          Viví el juego.
        </p>
        <div className="w-full max-w-xs space-y-3">
          <PrimaryButton onClick={() => setStep({ kind: 'create' })}>Crear grupo</PrimaryButton>
          <SecondaryButton onClick={() => setStep({ kind: 'join-code' })}>Unirme con código</SecondaryButton>
        </div>
      </div>
    )
  }

  if (step.kind === 'create') {
    return (
      <CreateGroupStep
        loading={loading}
        error={error}
        suggestedName={suggestedName}
        onBack={backFromInitial}
        onSubmit={async (name, emoji, color, creatorName) => {
          const result = await onCreateGroup(name, emoji, color, creatorName)
          if (!result.error && result.inviteCode) {
            onGroupCreated({ groupName: name, emoji, inviteCode: result.inviteCode })
          }
        }}
      />
    )
  }

  if (step.kind === 'join-code') {
    return (
      <JoinCodeStep
        loading={loading}
        error={error}
        initialCode={initialCode}
        onBack={backFromInitial}
        onLookup={async (code) => {
          const result = await onLookupCode(code)
          if (typeof result === 'string') return result
          setStep({ kind: 'join-confirm', lookup: result, code })
          return null
        }}
      />
    )
  }

  return (
    <JoinConfirmStep
      loading={loading}
      error={error}
      lookup={step.lookup}
      suggestedName={suggestedName}
      onBack={() => setStep({ kind: 'join-code' })}
      onJoin={(pick) => onJoinGroup(step.code, pick)}
    />
  )
}

function CreateGroupStep({
  loading,
  error,
  suggestedName,
  onBack,
  onSubmit,
}: {
  loading: boolean
  error: string | null
  suggestedName?: string
  onBack: () => void
  onSubmit: (name: string, emoji: string, color: string, creatorName: string) => void
}) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState(EMOJI_OPTIONS[0])
  const [color, setColor] = useState(COLOR_OPTIONS[0])
  const [creatorName, setCreatorName] = useState(suggestedName ?? '')

  const valid = name.trim().length > 0 && creatorName.trim().length > 0

  return (
    <div className="min-h-full flex flex-col items-center justify-center px-8 text-center">
      <StepHeader title="Crear grupo" onBack={onBack} />
      <div className="w-full max-w-xs space-y-4 text-left">
        <div>
          <label className="text-xs font-bold uppercase opacity-60 mb-1.5 block">Nombre del grupo</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Los de la cuadra"
            maxLength={60}
            autoFocus
            className="w-full rounded-lg px-3 py-2.5 border outline-none"
            style={inputStyle()}
          />
        </div>

        <div>
          <label className="text-xs font-bold uppercase opacity-60 mb-1.5 block">Emoji</label>
          <div className="flex flex-wrap gap-2">
            {EMOJI_OPTIONS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setEmoji(e)}
                className="w-10 h-10 rounded-lg border flex items-center justify-center text-xl"
                style={{ borderColor: emoji === e ? 'var(--color-ember-500)' : 'var(--color-wood-600)' }}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold uppercase opacity-60 mb-1.5 block">Color</label>
          <div className="flex flex-wrap gap-2">
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                className="w-9 h-9 rounded-full border-2"
                style={{ backgroundColor: c, borderColor: color === c ? 'var(--color-paper-50)' : 'transparent' }}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold uppercase opacity-60 mb-1.5 block">Tu nombre</label>
          <input
            value={creatorName}
            onChange={(e) => setCreatorName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && valid && !loading && onSubmit(name, emoji, color, creatorName)}
            placeholder="Como te van a ver los demás"
            maxLength={40}
            className="w-full rounded-lg px-3 py-2.5 border outline-none"
            style={inputStyle()}
          />
        </div>

        {error && (
          <p className="text-sm" style={{ color: '#d9695f' }}>
            {error}
          </p>
        )}

        <PrimaryButton onClick={() => onSubmit(name, emoji, color, creatorName)} disabled={!valid || loading}>
          {loading ? 'Creando...' : 'Crear y quedar de admin'}
        </PrimaryButton>
      </div>
    </div>
  )
}

export function GroupCreatedStep({
  groupName,
  emoji,
  inviteCode,
  onDone,
}: {
  groupName: string
  emoji: string
  inviteCode: string
  onDone: () => void
}) {
  const [copied, setCopied] = useState(false)
  const shareText = `Unite a "${groupName}" en Osobuco. Código: ${inviteCode} — ${window.location.origin}/?join=${inviteCode}`
  const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`

  return (
    <div className="min-h-full flex flex-col items-center justify-center px-8 text-center">
      <p className="text-4xl mb-3">{emoji}</p>
      <h2 className="font-poster text-2xl mb-1" style={{ color: 'var(--color-paper-50)' }}>
        {groupName}
      </h2>
      <p className="text-sm opacity-70 mb-6">Tu grupo está listo. Ya quedaste como admin.</p>

      <div className="w-full max-w-xs space-y-4">
        <div className="rounded-xl border px-4 py-5" style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'rgba(203, 170, 106, 0.08)' }}>
          <p className="text-xs font-bold uppercase opacity-60 mb-2">Código de invitación</p>
          <p className="font-poster text-3xl tracking-[0.2em]" style={{ color: 'var(--color-ember-500)' }}>
            {inviteCode}
          </p>
          <p className="text-xs opacity-50 mt-2">Vale por 7 días. Lo podés regenerar cuando quieras.</p>
        </div>

        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(inviteCode).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
          className="w-full py-2.5 rounded-xl font-bold border"
          style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
        >
          {copied ? 'Copiado' : 'Copiar código'}
        </button>

        <a
          href={waUrl}
          target="_blank"
          rel="noreferrer"
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-poster text-lg tracking-wide border-2"
          style={{ borderColor: 'var(--color-ember-600)', backgroundColor: 'var(--color-rojo-600)', color: 'var(--color-paper-50)' }}
        >
          <ShareIcon className="w-5 h-5" />
          Compartir por WhatsApp
        </a>

        <PrimaryButton onClick={onDone}>Entrar a la app</PrimaryButton>
      </div>
    </div>
  )
}

function JoinCodeStep({
  loading,
  error,
  initialCode,
  onBack,
  onLookup,
}: {
  loading: boolean
  error: string | null
  initialCode?: string
  onBack: () => void
  onLookup: (code: string) => Promise<string | null>
}) {
  const [code, setCode] = useState(initialCode ?? '')
  const [localError, setLocalError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  const submit = async () => {
    if (code.trim().length !== 8 || checking) return
    setChecking(true)
    setLocalError(null)
    const err = await onLookup(code.trim())
    setChecking(false)
    if (err) setLocalError(err)
  }

  return (
    <div className="min-h-full flex flex-col items-center justify-center px-8 text-center">
      <StepHeader title="Unirme con código" onBack={onBack} />
      <div className="w-full max-w-xs space-y-3">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="XXXXXXXX"
          maxLength={8}
          autoFocus
          className="w-full rounded-lg px-3 py-3 border outline-none text-center font-poster text-2xl tracking-[0.2em]"
          style={inputStyle()}
        />
        {(localError || error) && (
          <p className="text-sm" style={{ color: '#d9695f' }}>
            {localError ?? error}
          </p>
        )}
        <PrimaryButton onClick={submit} disabled={code.trim().length !== 8 || checking || loading}>
          {checking ? 'Buscando...' : 'Continuar'}
        </PrimaryButton>
      </div>
    </div>
  )
}

function JoinConfirmStep({
  loading,
  error,
  lookup,
  suggestedName,
  onBack,
  onJoin,
}: {
  loading: boolean
  error: string | null
  lookup: JoinLookup
  suggestedName?: string
  onBack: () => void
  onJoin: (pick: { existingUserId: string } | { newUserName: string }) => Promise<string | null>
}) {
  const [creatingNew, setCreatingNew] = useState(lookup.members.length === 0)
  const [newName, setNewName] = useState(suggestedName ?? '')
  const [localError, setLocalError] = useState<string | null>(null)

  const pickExisting = async (userId: string) => {
    setLocalError(null)
    const err = await onJoin({ existingUserId: userId })
    if (err) setLocalError(err)
  }

  const submitNew = async () => {
    if (!newName.trim() || loading) return
    setLocalError(null)
    const err = await onJoin({ newUserName: newName.trim() })
    if (err) setLocalError(err)
  }

  return (
    <div className="min-h-full flex flex-col items-center justify-center px-8 text-center">
      <StepHeader title="Confirmar" onBack={onBack} />
      <div className="w-full max-w-xs space-y-4 text-left">
        <p className="text-center">
          Te estás uniendo a <span className="font-bold">{lookup.group.emoji} {lookup.group.name}</span>
          {lookup.createdByName && (
            <>
              , creado por <span className="font-bold">{lookup.createdByName}</span>
            </>
          )}
          .
        </p>

        {!creatingNew ? (
          <>
            <p className="text-xs font-bold uppercase opacity-60">¿Quién sos?</p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {lookup.members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => pickExisting(m.id)}
                  disabled={loading}
                  className="w-full text-left px-3 py-2.5 rounded-lg border disabled:opacity-40"
                  style={{ borderColor: 'var(--color-wood-600)', color: 'var(--color-paper-100)' }}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setCreatingNew(true)}
              className="text-sm underline opacity-70 w-full text-center"
            >
              Soy un jugador nuevo
            </button>
          </>
        ) : (
          <>
            <label className="text-xs font-bold uppercase opacity-60 mb-1.5 block">Tu nombre</label>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitNew()}
              placeholder="Como te van a ver los demás"
              maxLength={40}
              autoFocus
              className="w-full rounded-lg px-3 py-2.5 border outline-none"
              style={inputStyle()}
            />
            {lookup.members.length > 0 && (
              <button
                type="button"
                onClick={() => setCreatingNew(false)}
                className="text-sm underline opacity-70 w-full text-center"
              >
                Ya soy parte del grupo
              </button>
            )}
            <PrimaryButton onClick={submitNew} disabled={!newName.trim() || loading}>
              {loading ? 'Entrando...' : 'Unirme'}
            </PrimaryButton>
          </>
        )}

        {(localError || error) && (
          <p className="text-sm text-center" style={{ color: '#d9695f' }}>
            {localError ?? error}
          </p>
        )}
      </div>
    </div>
  )
}
