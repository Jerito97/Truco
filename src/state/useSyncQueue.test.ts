import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useSyncQueue } from './useSyncQueue'

const STORAGE_KEY = 'la-mesa-pending-syncs-v1'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useSyncQueue', () => {
  it('encola un partido, lo manda con su clientId y lo saca de la cola si el servidor confirma', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useSyncQueue())

    act(() => {
      result.current.enqueue('match-1', { teamAName: 'Nosotros' })
    })

    await waitFor(() => expect(result.current.pendingIds).not.toContain('match-1'))

    expect(fetchMock).toHaveBeenCalledWith('/api/matches', expect.objectContaining({ method: 'POST' }))
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body).toMatchObject({ clientId: 'match-1', teamAName: 'Nosotros' })
  })

  it('guarda el Elo que devuelve el servidor, para mostrarlo en el resumen sin esperar al historial', async () => {
    const elo = [{ user_id: 'a', elo_before: 1000, elo_team_delta: 16, elo_pica_delta: 0, elo_after: 1016 }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'm1', elo }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useSyncQueue())
    act(() => {
      result.current.enqueue('match-elo', { teamAName: 'Nosotros' })
    })

    await waitFor(() => expect(result.current.savedByLocalId['match-elo']).toEqual({ elo }))
  })

  it('si el POST falla (sin señal), el partido se queda pendiente para reintentar', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useSyncQueue())
    act(() => {
      result.current.enqueue('match-2', { teamAName: 'Nosotros' })
    })

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(result.current.pendingIds).toContain('match-2')
  })

  it('completa el clientId con el localId para partidos que quedaron encolados antes del fix anti-duplicado', async () => {
    // Simula lo que dejó guardado una versión vieja de la app: el payload no
    // tenía clientId todavía.
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ localId: 'old-match', payload: { teamAName: 'Nosotros' } }]),
    )
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => useSyncQueue())

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.clientId).toBe('old-match')
  })

  it('enqueue es idempotente: un mismo id ya pendiente no se vuelve a encolar ni reenviar', async () => {
    let resolveFetch!: (v: Response) => void
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useSyncQueue())
    act(() => {
      result.current.enqueue('match-3', { teamAName: 'A' })
    })
    act(() => {
      result.current.enqueue('match-3', { teamAName: 'A (otro intento)' })
    })

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.pendingIds).toEqual(['match-3'])

    resolveFetch(new Response(null, { status: 201 }))
    await waitFor(() => expect(result.current.pendingIds).toEqual([]))
  })

  it('un partido que se encola mientras se está subiendo otro también se manda', async () => {
    const resolvers: ((v: Response) => void)[] = []
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>((resolve) => resolvers.push(resolve)))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useSyncQueue())
    act(() => {
      result.current.enqueue('match-4', { teamAName: 'A' })
    })
    act(() => {
      result.current.enqueue('match-5', { teamAName: 'B' })
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    resolvers[0](new Response(null, { status: 201 }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    resolvers[1](new Response(null, { status: 201 }))
    await waitFor(() => expect(result.current.pendingIds).toEqual([]))
  })

  it('reintenta lo pendiente al volver a la app, sin depender del aviso de conexión', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useSyncQueue())
    act(() => {
      result.current.enqueue('match-6', { teamAName: 'A' })
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(result.current.pendingIds).toEqual([]))
  })

  it('manda hace cuánto terminó el partido, para que no quede con la fecha en que volvió la señal', async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ localId: 'offline', finishedAt: twoHoursAgo, payload: { teamAName: 'A' } }]),
    )
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    renderHook(() => useSyncQueue())

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.finishedSecondsAgo).toBeGreaterThanOrEqual(7200)
    expect(body.finishedSecondsAgo).toBeLessThan(7260)
  })
})
