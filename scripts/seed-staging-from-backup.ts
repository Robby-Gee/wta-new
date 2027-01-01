// Load a full JSON backup (backups/full-2026-season-*.json) into the STAGING schema,
// put everything under an archived 2026 season, freeze per-event results and create the 2027 season.
// Usage: npx tsx scripts/seed-staging-from-backup.ts backups/full-2026-season-2027-01-01.json
import { PrismaClient } from '@prisma/client'
import fs from 'fs'

if (!process.env.DATABASE_URL?.includes('schema=staging')) {
  throw new Error('Refusing to run: DATABASE_URL is not the staging schema')
}

const prisma = new PrismaClient()
const file = process.argv[2]
const backup = JSON.parse(fs.readFileSync(file, 'utf8'))
const dates = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k]) o[k] = new Date(o[k] as string)
  return o
}

async function main() {
  const existing = await prisma.season.count()
  if (existing > 0) throw new Error('Staging already has seasons; wipe it first')

  const admin = backup.users.find((u: { isAdmin: boolean }) => u.isAdmin)

  await prisma.$transaction(async tx => {
    const s2026 = await tx.season.create({ data: { year: 2026, startingPoints: 50, scoringVersion: 1, status: 'ARCHIVED' } })
    await tx.season.create({ data: { year: 2027, startingPoints: 50, scoringVersion: 2, status: 'ACTIVE' } })

    await tx.user.createMany({ data: backup.users.map((u: Record<string, unknown>) => dates({ ...u }, ['createdAt', 'updatedAt'])) })
    await tx.player.createMany({ data: backup.players.map((p: Record<string, unknown>) => dates({ ...p }, ['createdAt', 'updatedAt'])) })
    await tx.tournament.createMany({
      data: backup.tournaments.map((t: Record<string, unknown>) => ({
        ...dates({ ...t }, ['startDate', 'endDate', 'createdAt', 'updatedAt']),
        seasonId: s2026.id,
        status: 'COMPLETED',
        datesConfirmed: true,
      })),
    })
    // The admin account's test picks are dropped (they remain in the backup file)
    const picks = backup.picks.filter((p: { userId: string }) => p.userId !== admin?.id)
    await tx.pick.createMany({ data: picks.map((p: Record<string, unknown>) => dates({ ...p }, ['createdAt'])) })
    await tx.match.createMany({ data: backup.matches.map((m: Record<string, unknown>) => dates({ ...m }, ['createdAt', 'matchDate'])) })

    // Freeze 2026 per-event results exactly as they were scored at the time
    const byUserEvent = new Map<string, { userId: string; tournamentId: string; spent: number; earned: number }>()
    for (const p of picks) {
      const k = `${p.userId}|${p.tournamentId}`
      const r = byUserEvent.get(k) ?? { userId: p.userId, tournamentId: p.tournamentId, spent: 0, earned: 0 }
      r.spent += p.costPaid
      r.earned += p.pointsEarned
      byUserEvent.set(k, r)
    }
    await tx.eventResult.createMany({
      data: Array.from(byUserEvent.values()).map(r => ({ ...r, net: r.earned - r.spent, missed: false })),
    })
  }, { timeout: 60000 })

  // Check against the final 2026 leaderboard
  const expected: Record<string, number> = { Gurj: 201, William: 173, Robby: 130, Adam: 78, Michael: 35 }
  const users = await prisma.user.findMany({ where: { hiddenFromLeaderboard: false }, include: { eventResults: true } })
  let ok = true
  for (const u of users) {
    const total = 50 + u.eventResults.reduce((s, r) => s + r.net, 0)
    const want = expected[u.name ?? '']
    console.log(`${(u.name ?? '?').padEnd(8)} ${total}  expected ${want}  ${total === want ? 'OK' : 'MISMATCH'}`)
    if (total !== want) ok = false
  }
  console.log(ok ? 'All 2026 totals match.' : 'TOTALS DO NOT MATCH')
}

main().finally(() => prisma.$disconnect())
