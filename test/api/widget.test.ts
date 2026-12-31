import { describe, expect, it } from 'vitest'
import { generateWidgetKey, toWidgetMatch, WIDGET_KEY_RE } from '../../api/_lib/widget.js'

describe('link del widget', () => {
  it('genera claves válidas y distintas', () => {
    const keys = Array.from({ length: 50 }, generateWidgetKey)
    expect(keys.every((k) => WIDGET_KEY_RE.test(k))).toBe(true)
    expect(new Set(keys).size).toBe(50)
  })

  it('pone primero a los ganadores, y solo con nombres, resultado y fecha', () => {
    const row = {
      id: 'm1',
      group_id: 'g1',
      played_at: '2026-12-30T02:40:00Z',
      team_a_player_ids: ['u1'],
      team_b_player_ids: ['u2'],
      team_a_player_names: ['Will', 'Jimbo'],
      team_b_player_names: ['Monti', 'Ini'],
      score_a: 27,
      score_b: 30,
      winner: 'B' as const,
    }
    expect(toWidgetMatch(row)).toEqual({
      playedAt: '2026-12-30T02:40:00.000Z',
      winner: { players: ['Monti', 'Ini'], score: 30 },
      loser: { players: ['Will', 'Jimbo'], score: 27 },
    })
  })
})
