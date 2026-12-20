import { useEffect, useRef, useState } from 'react'
import type { MatchMessage } from '../types'
import { useMatchChat } from '../state/useMatchChat'
import { useVisualViewportMetrics } from '../state/useVisualViewportMetrics'
import { ChatIcon } from './icons'
import { ScreenHeader } from './ScreenHeader'

function Bubble({ message, isMine }: { message: MatchMessage; isMine: boolean }) {
  return (
    <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
      <div className="max-w-[80%] min-w-0">
        {!isMine && (
          <p className="text-[11px] mb-0.5 px-1 truncate opacity-60" style={{ color: 'var(--color-paper-100)' }}>
            {message.user_name}
          </p>
        )}
        <div
          className="rounded-2xl px-4 py-2.5 text-sm break-words"
          style={
            isMine
              ? { backgroundColor: 'var(--color-ember-600)', color: 'var(--color-wood-950)' }
              : { border: '1px solid rgba(203, 170, 106, 0.3)', color: 'var(--color-paper-100)' }
          }
        >
          {message.content}
        </div>
      </div>
    </div>
  )
}

// Chat de un partido EN VIVO: lo puede abrir tanto quien juega (desde
// MatchLive) como quien lo está mirando desde "en vivo ahora" en Inicio
// (desde HomeDashboard) — cualquiera del grupo puede comentar, no solo los
// que juegan. onMessagesSeen avisa al padre cuántos mensajes se vieron, para
// que actualice el numerito de "no leídos" (ver useChatReadState).
export function MatchChat({
  matchId,
  userId,
  onBack,
  onMessagesSeen,
}: {
  matchId: string
  userId: string
  onBack: () => void
  onMessagesSeen: (count: number) => void
}) {
  const { messages, loading, sending, error, send } = useMatchChat(matchId, userId)
  const [draft, setDraft] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const { top, height, keyboardOpen } = useVisualViewportMetrics()

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages])

  useEffect(() => {
    if (!loading) onMessagesSeen(messages.length)
    // Mientras la ventanita sigue abierta y entran mensajes nuevos, se van
    // marcando como vistos de a uno: no hace falta esperar a que se cierre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, loading])

  const submit = () => {
    if (!draft.trim() || sending) return
    send(draft)
    setDraft('')
  }

  return (
    <div
      className="fixed left-0 right-0 z-50 flex flex-col"
      style={{ top, height, paddingTop: 'env(safe-area-inset-top, 0px)', backgroundColor: 'var(--color-wood-950)' }}
    >
      <div className="max-w-md mx-auto w-full px-4 flex-1 flex flex-col gap-4 min-h-0">
        <ScreenHeader title="Chat del partido" onBack={onBack} />

        <div className="flex-1 flex flex-col justify-end gap-3 min-h-0 overflow-y-auto">
          {!loading && messages.length === 0 && (
            <p className="text-sm text-center opacity-60 py-6">Todavía no hay mensajes. Mandá el primero.</p>
          )}
          {messages.map((m) => (
            <Bubble key={m.id} message={m} isMine={m.user_id === userId} />
          ))}
          {error && (
            <p className="text-sm text-center" style={{ color: '#d9695f' }}>
              {error}
            </p>
          )}
          <div ref={bottomRef} />
        </div>

        <div
          className="-mx-4 px-4 pt-3 flex items-center gap-2 shrink-0"
          style={{
            paddingBottom: keyboardOpen ? '0.75rem' : 'calc(0.75rem + env(safe-area-inset-bottom, 0px))',
            backgroundColor: 'var(--color-wood-900)',
            borderTop: '1px solid rgba(203, 170, 106, 0.2)',
            boxShadow: '0 -8px 20px rgba(0,0,0,0.35)',
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Escribí un mensaje..."
            className="flex-1 min-w-0 rounded-xl px-3 py-2.5 border outline-none"
            style={{
              borderColor: 'rgba(203, 170, 106, 0.35)',
              backgroundColor: 'rgba(0,0,0,0.2)',
              color: 'var(--color-paper-50)',
            }}
          />
          <button
            type="button"
            onClick={submit}
            disabled={!draft.trim() || sending}
            aria-label="Enviar"
            className="w-11 h-11 shrink-0 rounded-full border-2 flex items-center justify-center disabled:opacity-40"
            style={{
              borderColor: 'var(--color-ember-600)',
              backgroundColor: 'var(--color-rojo-600)',
              color: 'var(--color-paper-50)',
            }}
          >
            <ChatIcon className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  )
}
