import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useAppState } from './useAppState'
import { TARGET_SCORE } from '../types'

const setup = {
  teamAName: 'Nosotros',
  teamBName: 'Ellos',
  teamAPlayerIds: ['a1', 'a2', 'a3'],
  teamBPlayerIds: ['b1', 'b2', 'b3'],
  teamAPlayerNames: ['Ana', 'Bruno', 'Cami'],
  teamBPlayerNames: ['Dani', 'Emi', 'Fer'],
  pairings: [
    { teamAPlayerId: 'a1', teamAPlayerName: 'Ana', teamBPlayerId: 'b1', teamBPlayerName: 'Dani' },
    { teamAPlayerId: 'a2', teamAPlayerName: 'Bruno', teamBPlayerId: 'b2', teamBPlayerName: 'Emi' },
    { teamAPlayerId: 'a3', teamAPlayerName: 'Cami', teamBPlayerId: 'b3', teamBPlayerName: 'Fer' },
  ],
}

beforeEach(() => {
  localStorage.clear()
  // Nunca deja el fetch colgado sin mock: por default resuelve como si el
  // guardado hubiera funcionado, así los tests que no les importa la
  // sincronización no quedan esperando una promesa que nadie resuelve.
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 201 })),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useAppState', () => {
  it('startMatch arranca un partido en juego, 0 a 0, mano del equipo A', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))

    expect(result.current.activeMatch).toMatchObject({
      status: 'playing',
      scoreA: 0,
      scoreB: 0,
      manoTeam: 'A',
      teamAName: 'Nosotros',
      teamBName: 'Ellos',
    })
  })

  it('addPoint suma al equipo correcto y no toca al otro', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    act(() => result.current.addPoint('A'))
    act(() => result.current.addPoint('A'))
    act(() => result.current.addPoint('B'))

    expect(result.current.activeMatch).toMatchObject({ scoreA: 2, scoreB: 1, status: 'playing' })
  })

  it('al llegar a TARGET_SCORE no termina solo: pasa a "confirming" primero', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))

    expect(result.current.activeMatch).toMatchObject({ scoreA: TARGET_SCORE, status: 'confirming' })
    expect(result.current.activeMatch?.finishedAt).toBeUndefined()
  })

  it('confirmFinish cierra el partido de verdad (recién ahí queda "finished")', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))
    act(() => result.current.confirmFinish())

    expect(result.current.activeMatch).toMatchObject({ scoreA: TARGET_SCORE, status: 'finished' })
    expect(result.current.activeMatch?.finishedAt).toBeTruthy()
  })

  it('backToScoreboard vuelve a "playing" sin tocar el marcador, y se puede seguir jugando', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))
    act(() => result.current.backToScoreboard())

    expect(result.current.activeMatch).toMatchObject({ scoreA: TARGET_SCORE, status: 'playing' })

    // Si se corrige el marcador y baja de TARGET_SCORE, no vuelve a aparecer
    // la confirmación sola (solo addPoint la puede volver a disparar).
    act(() => result.current.subtractPoint('A'))
    expect(result.current.activeMatch).toMatchObject({ scoreA: TARGET_SCORE - 1, status: 'playing' })
  })

  it('confirmFinish y backToScoreboard no hacen nada si el partido no está en "confirming"', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    act(() => result.current.confirmFinish())
    expect(result.current.activeMatch?.status).toBe('playing')
    act(() => result.current.backToScoreboard())
    expect(result.current.activeMatch?.status).toBe('playing')
  })

  it('subtractPoint no baja de 0 y no hace nada si el partido no está en juego', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    act(() => result.current.subtractPoint('A'))
    expect(result.current.activeMatch?.scoreA).toBe(0)

    for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))
    expect(result.current.activeMatch?.status).toBe('confirming')
    act(() => result.current.subtractPoint('A'))
    expect(result.current.activeMatch?.scoreA).toBe(TARGET_SCORE) // no cambia: está esperando confirmación

    act(() => result.current.confirmFinish())
    act(() => result.current.subtractPoint('A'))
    expect(result.current.activeMatch?.scoreA).toBe(TARGET_SCORE) // no cambia: ya terminó
  })

  describe('scoreEvents (para el gráfico de progresión)', () => {
    it('addPoint registra un evento por cada punto, del equipo que corresponde', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.addPoint('A'))
      act(() => result.current.addPoint('B'))

      const events = result.current.activeMatch?.scoreEvents
      expect(events).toHaveLength(2)
      expect(events?.[0]).toMatchObject({ team: 'A', delta: 1 })
      expect(events?.[1]).toMatchObject({ team: 'B', delta: 1 })
    })

    it('subtractPoint deshace el último evento de ese equipo, no el de otro', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.addPoint('A'))
      act(() => result.current.addPoint('B'))
      act(() => result.current.subtractPoint('A'))

      const events = result.current.activeMatch?.scoreEvents
      expect(events).toHaveLength(1)
      expect(events?.[0]).toMatchObject({ team: 'B', delta: 1 })
    })

    it('closePicaPica agrega un solo evento con la diferencia completa, al equipo que la ganó', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.enterPicaPica())
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.addPicaPicaPoint(1, 'B'))
      act(() => result.current.closePicaPica()) // sumA=2, sumB=1, diff=+1 para A

      const events = result.current.activeMatch?.scoreEvents
      expect(events).toHaveLength(1)
      expect(events?.[0]).toMatchObject({ team: 'A', delta: 1 })
    })

    it('closePicaPica no agrega ningún evento si empataron', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.enterPicaPica())
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.addPicaPicaPoint(1, 'B'))
      act(() => result.current.closePicaPica()) // sumA=1, sumB=1, diff=0

      expect(result.current.activeMatch?.scoreEvents).toHaveLength(0)
    })
  })

  it('rematch arma un partido nuevo (id distinto, 0 a 0) e intercambia la mano', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    const firstId = result.current.activeMatch?.id
    for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))

    act(() => result.current.rematch())

    expect(result.current.activeMatch?.id).not.toBe(firstId)
    expect(result.current.activeMatch).toMatchObject({
      status: 'playing',
      scoreA: 0,
      scoreB: 0,
      manoTeam: 'B', // era 'A' en el partido anterior
      teamAName: 'Nosotros',
      teamBName: 'Ellos',
    })
  })

  it('clearMatch borra el partido activo', () => {
    const { result } = renderHook(() => useAppState())
    act(() => result.current.startMatch(setup))
    act(() => result.current.clearMatch())
    expect(result.current.activeMatch).toBeNull()
  })

  describe('pica-pica', () => {
    it('enterPicaPica arma un duelo en 0 a 0 por cada pareja', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.enterPicaPica())

      expect(result.current.activeMatch?.inPicaPica).toBe(true)
      expect(result.current.activeMatch?.picaPicaDuels).toEqual([
        { scoreA: 0, scoreB: 0 },
        { scoreA: 0, scoreB: 0 },
        { scoreA: 0, scoreB: 0 },
      ])
    })

    it('closePicaPica solo le suma al equipo que ganó la diferencia, no al que perdió', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.addPoint('A')) // scoreA=1, para no confundir con lo que suma pica-pica
      act(() => result.current.enterPicaPica())

      // Duelo 0: A gana 2-0. Duelo 1: B gana 0-1. Duelo 2: empatan 1-1.
      // sumA=3, sumB=2, diff=+1 para A.
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.addPicaPicaPoint(1, 'B'))
      act(() => result.current.addPicaPicaPoint(2, 'A'))
      act(() => result.current.addPicaPicaPoint(2, 'B'))
      act(() => result.current.closePicaPica())

      expect(result.current.activeMatch).toMatchObject({
        scoreA: 2, // 1 (de antes) + 1 (la diferencia del pica-pica)
        scoreB: 0, // no le suma nada al que perdió la diferencia
        inPicaPica: false,
        picaPicaTotalA: 3,
        picaPicaTotalB: 2,
        picaPicaRounds: 1,
      })
    })

    it('si la diferencia del pica-pica llega a TARGET_SCORE, pasa a "confirming" (no termina solo)', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      for (let i = 0; i < TARGET_SCORE - 1; i++) act(() => result.current.addPoint('A'))
      act(() => result.current.enterPicaPica())
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.closePicaPica())

      expect(result.current.activeMatch).toMatchObject({ scoreA: TARGET_SCORE, status: 'confirming' })
    })

    it('subtractPicaPicaPoint no baja de 0', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.enterPicaPica())
      act(() => result.current.subtractPicaPicaPoint(0, 'A'))
      expect(result.current.activeMatch?.picaPicaDuels[0]).toEqual({ scoreA: 0, scoreB: 0 })
    })

    it('cancelPicaPica vuelve a la pantalla del marcador sin tocar el resultado', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      act(() => result.current.enterPicaPica())
      act(() => result.current.addPicaPicaPoint(0, 'A'))
      act(() => result.current.cancelPicaPica())

      expect(result.current.activeMatch).toMatchObject({ inPicaPica: false, picaPicaDuels: [], scoreA: 0, scoreB: 0 })
    })
  })

  describe('isSyncPending', () => {
    it('todavía no sincroniza mientras espera confirmación', () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))

      expect(result.current.activeMatch?.status).toBe('confirming')
      expect(result.current.isSyncPending).toBe(false)
    })

    it('es true apenas se confirma el cierre (sin parpadeo) y pasa a false cuando el servidor confirma', async () => {
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))
      act(() => result.current.confirmFinish())

      // El fix es justamente que esto ya sea true en el mismo render en el
      // que el partido pasa a "finished", sin esperar un ciclo extra.
      expect(result.current.isSyncPending).toBe(true)

      await waitFor(() => expect(result.current.isSyncPending).toBe(false))
    })

    it('sigue en true si el guardado falla (offline) hasta que se pueda reintentar', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))
      act(() => result.current.confirmFinish())

      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled())
      expect(result.current.isSyncPending).toBe(true)
    })
  })

  describe('tournamentContext (cruce de un torneo)', () => {
    it('manda los 4 campos de torneo al guardar, con el índice de equipo del ganador', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
      vi.stubGlobal('fetch', fetchMock)
      const { result } = renderHook(() => useAppState())
      act(() =>
        result.current.startMatch({
          ...setup,
          tournamentContext: { tournamentId: 't1', roundIndex: 1, fixtureIndex: 0, teamAIndex: 2, teamBIndex: 5 },
        }),
      )
      for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('B')) // gana el equipo B (teamBIndex: 5)
      act(() => result.current.confirmFinish())

      await waitFor(() => expect(fetchMock).toHaveBeenCalled())
      const call = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/matches'))
      if (!call) throw new Error('no se llamó a /api/matches')
      const body = JSON.parse((call[1] as RequestInit).body as string)
      expect(body).toMatchObject({
        tournamentId: 't1',
        tournamentRound: 1,
        tournamentIndex: 0,
        tournamentWinnerIndex: 5,
      })
    })

    it('un partido sin tournamentContext no manda esos campos', async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
      vi.stubGlobal('fetch', fetchMock)
      const { result } = renderHook(() => useAppState())
      act(() => result.current.startMatch(setup))
      for (let i = 0; i < TARGET_SCORE; i++) act(() => result.current.addPoint('A'))
      act(() => result.current.confirmFinish())

      await waitFor(() => expect(fetchMock).toHaveBeenCalled())
      const call = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/matches'))
      if (!call) throw new Error('no se llamó a /api/matches')
      const body = JSON.parse((call[1] as RequestInit).body as string)
      expect(body.tournamentId).toBeUndefined()
    })
  })

  it('un partido ya guardado no se vuelve a mandar al reabrir la app, y conserva su Elo', async () => {
    const elo = [{ user_id: 'a1', elo_before: 1000, elo_team_delta: 12, elo_pica_delta: 0, elo_after: 1012 }]
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ id: 'm1', elo }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    const first = renderHook(() => useAppState())
    act(() => first.result.current.startMatch(setup))
    act(() => {
      for (let i = 0; i < TARGET_SCORE; i++) first.result.current.addPoint('A')
    })
    act(() => first.result.current.confirmFinish())
    await waitFor(() => expect(first.result.current.eloForActiveMatch).toEqual(elo))
    expect(first.result.current.isSyncPending).toBe(false)
    first.unmount()

    fetchMock.mockClear()
    const second = renderHook(() => useAppState())
    await act(async () => {})
    expect(second.result.current.activeMatch?.status).toBe('finished')
    expect(second.result.current.eloForActiveMatch).toEqual(elo)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
