import { describe, expect, it } from 'vitest'
import { livePicaPicaDuels } from './picaPica'

const pairings = [
  { teamAPlayerId: 'a1', teamAPlayerName: 'Ana', teamBPlayerId: 'b1', teamBPlayerName: 'Beto' },
  { teamAPlayerId: 'a2', teamAPlayerName: 'Cami', teamBPlayerId: 'b2', teamBPlayerName: 'Dani' },
]
const names = [
  { aId: 'a1', bId: 'b1', aName: 'Ana', bName: 'Beto' },
  { aId: 'a2', bId: 'b2', aName: 'Cami', bName: 'Dani' },
]
const closed = {
  duels: [
    { ...names[0], scoreA: 3, scoreB: 1 },
    { ...names[1], scoreA: 0, scoreB: 4 },
  ],
}

describe('livePicaPicaDuels', () => {
  it('sin pica-pica no hay nada que mostrar', () => {
    expect(livePicaPicaDuels({ pairings, picaPicaDuels: [], picaPicaRoundsHistory: [], inPicaPica: false })).toEqual([])
  })

  it('muestra la primera ronda mientras se juega, antes de cerrarla', () => {
    const picaPicaDuels = [
      { scoreA: 2, scoreB: 0 },
      { scoreA: 0, scoreB: 0 },
    ]
    expect(livePicaPicaDuels({ pairings, picaPicaDuels, picaPicaRoundsHistory: [], inPicaPica: true })).toEqual([
      { ...names[0], scoreA: 2, scoreB: 0 },
      { ...names[1], scoreA: 0, scoreB: 0 },
    ])
  })

  it('suma la ronda en juego a las cerradas, sin modificar las cerradas', () => {
    const picaPicaDuels = [
      { scoreA: 1, scoreB: 2 },
      { scoreA: 5, scoreB: 0 },
    ]
    expect(livePicaPicaDuels({ pairings, picaPicaDuels, picaPicaRoundsHistory: [closed], inPicaPica: true })).toEqual([
      { ...names[0], scoreA: 4, scoreB: 3 },
      { ...names[1], scoreA: 5, scoreB: 4 },
    ])
    expect(closed.duels[0].scoreA).toBe(3)
  })

  it('entre rondas muestra solo lo ya cerrado', () => {
    expect(livePicaPicaDuels({ pairings, picaPicaDuels: [], picaPicaRoundsHistory: [closed], inPicaPica: false })).toEqual(
      closed.duels,
    )
  })
})
