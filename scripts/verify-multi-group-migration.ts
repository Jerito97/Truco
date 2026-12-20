// Snapshot de antes/después de la migración multi-grupo: cuenta partidos,
// jugadores y torneos, y guarda el Elo de cada jugador — todo tiene que
// coincidir exacto entre el snapshot "antes" y el "después" (ver el plan de
// migración). No se ejecuta en producción por sí solo: hay que apuntarle a
// mano la base que corresponda con DATABASE_URL.
import { getPool } from '../api/_lib/db.js'
import fs from 'node:fs'

interface Snapshot {
  totalUsers: number
  totalMatches: number
  totalTournaments: number
  totalMatchElo: number
  // userId -> elo_rating, ordenado por id para que el diff sea estable.
  eloByUser: Record<string, number>
}

async function takeSnapshot(groupFilter: string | null): Promise<Snapshot> {
  const pool = getPool()
  const where = groupFilter ? `where group_id = '${groupFilter}'` : ''

  const totalUsers = await pool.query(`select count(*)::int as n from users ${where}`)
  const totalMatches = await pool.query(`select count(*)::int as n from matches ${where}`)
  const totalTournaments = await pool.query(`select count(*)::int as n from tournaments ${where}`)
  // match_elo no tiene group_id propio salvo que lo agreguemos: se cuenta
  // via join a matches para que el filtro de grupo siga siendo válido en
  // los dos lados de la migración.
  const totalMatchElo = await pool.query(
    groupFilter
      ? `select count(*)::int as n from match_elo me join matches m on m.id = me.match_id where m.group_id = '${groupFilter}'`
      : `select count(*)::int as n from match_elo`,
  )
  const eloRows = await pool.query(`select id, elo_rating from users ${where} order by id`)

  const eloByUser: Record<string, number> = {}
  for (const row of eloRows.rows) eloByUser[row.id] = row.elo_rating

  return {
    totalUsers: totalUsers.rows[0].n,
    totalMatches: totalMatches.rows[0].n,
    totalTournaments: totalTournaments.rows[0].n,
    totalMatchElo: totalMatchElo.rows[0].n,
    eloByUser,
  }
}

async function main() {
  const [, , mode, outPath, groupFilter] = process.argv
  if (mode !== 'before' && mode !== 'after') {
    console.error('Uso: tsx verify-multi-group-migration.ts <before|after> <archivo-snapshot.json> [group_id]')
    process.exit(1)
  }

  const pool = getPool()
  if (mode === 'before') {
    const snap = await takeSnapshot(null)
    fs.writeFileSync(outPath, JSON.stringify(snap, null, 2))
    console.log('Snapshot "antes" guardado en', outPath)
    console.log(`  usuarios=${snap.totalUsers} partidos=${snap.totalMatches} torneos=${snap.totalTournaments} match_elo=${snap.totalMatchElo}`)
  } else {
    if (!groupFilter) {
      console.error('Para "after" hace falta pasar el group_id del grupo migrado (ej: el de "Google")')
      process.exit(1)
    }
    const before = JSON.parse(fs.readFileSync(outPath, 'utf8')) as Snapshot
    const after = await takeSnapshot(groupFilter)

    let ok = true
    const check = (label: string, a: number, b: number) => {
      const same = a === b
      if (!same) ok = false
      console.log(`${same ? '✓' : '✗ DIFIERE'} ${label}: antes=${a} después=${b}`)
    }
    check('usuarios', before.totalUsers, after.totalUsers)
    check('partidos', before.totalMatches, after.totalMatches)
    check('torneos', before.totalTournaments, after.totalTournaments)
    check('filas de match_elo', before.totalMatchElo, after.totalMatchElo)

    const beforeIds = Object.keys(before.eloByUser)
    const afterIds = Object.keys(after.eloByUser)
    if (beforeIds.length !== afterIds.length) {
      ok = false
      console.log(`✗ DIFIERE cantidad de jugadores con Elo: antes=${beforeIds.length} después=${afterIds.length}`)
    }
    let eloMismatches = 0
    for (const id of beforeIds) {
      if (before.eloByUser[id] !== after.eloByUser[id]) {
        eloMismatches++
        console.log(`✗ Elo distinto para ${id}: antes=${before.eloByUser[id]} después=${after.eloByUser[id]}`)
      }
    }
    if (eloMismatches === 0) console.log(`✓ Elo de los ${beforeIds.length} jugadores coincide exacto`)
    else ok = false

    console.log(ok ? '\n✓✓✓ VERIFICACIÓN OK: todo coincide exacto.' : '\n✗✗✗ VERIFICACIÓN FALLÓ: hay diferencias arriba.')
    if (!ok) process.exit(1)
  }

  await pool.end()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
