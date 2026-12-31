import { describe, expect, it } from 'vitest'
import { remapMatchIds } from '../../api/_lib/moveMatch.js'

describe('remapMatchIds', () => {
  it('cambia al que se queda por su copia, también en el pica-pica, y deja igual al resto', () => {
    const match = {
      team_a_player_ids: ['pedro', 'ana'],
      team_b_player_ids: ['beto', 'cami'],
      pica_pica_rounds: [{ duels: [{ aId: 'pedro', bId: 'beto', scoreA: 2, scoreB: 0 }, { aName: 'viejo', scoreA: 0, scoreB: 1 }] }],
    }
    expect(remapMatchIds(match, new Map([['pedro', 'pedro2']]))).toEqual({
      teamA: ['pedro2', 'ana'],
      teamB: ['beto', 'cami'],
      rounds: [{ duels: [{ aId: 'pedro2', bId: 'beto', scoreA: 2, scoreB: 0 }, { aName: 'viejo', scoreA: 0, scoreB: 1 }] }],
    })
  })
})
