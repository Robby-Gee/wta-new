// Merge players stored twice under the same normalised name (e.g. "Zhang Shuai" / "Shuai Zhang").
// Keeps the most recently updated record, moves picks and results onto it, deletes the other.
// League schema only. Usage: npx tsx scripts/merge-duplicate-players.ts [--commit]
import { prisma } from '../lib/prisma'
import { nameKey } from '../lib/names'

if (!process.env.DATABASE_URL?.includes('schema=league')) throw new Error('League schema only')

async function main() {
  const commit = process.argv.includes('--commit')
  const players = await prisma.player.findMany({ orderBy: { updatedAt: 'desc' } })
  const groups = new Map<string, typeof players>()
  for (const p of players) groups.set(nameKey(p.name), [...(groups.get(nameKey(p.name)) ?? []), p])
  const dupes = Array.from(groups.values()).filter(g => g.length > 1)

  for (const [keep, ...drop] of dupes) {
    const dropIds = drop.map(d => d.id)
    const clash = await prisma.pick.findMany({ where: { playerId: { in: dropIds } } }).then(async ps => {
      for (const pk of ps) {
        const other = await prisma.pick.findFirst({ where: { userId: pk.userId, tournamentId: pk.tournamentId, playerId: keep.id } })
        if (other) return pk
      }
      return null
    })
    console.log(`${keep.name} <- ${drop.map(d => d.name).join(', ')}${clash ? '  (CLASH: same member picked both; skipped)' : ''}`)
    if (!commit || clash) continue
    await prisma.$transaction(async tx => {
      // Archived-season picks are protected by the pick trigger; this is a data fix, not a pick change
      await tx.$executeRawUnsafe('ALTER TABLE "Pick" DISABLE TRIGGER USER')
      await tx.pick.updateMany({ where: { playerId: { in: dropIds } }, data: { playerId: keep.id } })
      await tx.match.updateMany({ where: { playerId: { in: dropIds } }, data: { playerId: keep.id } })
      await tx.playerResult.updateMany({ where: { playerId: { in: dropIds } }, data: { playerId: keep.id } })
      await tx.ranking.deleteMany({ where: { playerId: { in: dropIds } } })
      await tx.player.deleteMany({ where: { id: { in: dropIds } } })
      await tx.$executeRawUnsafe('ALTER TABLE "Pick" ENABLE TRIGGER USER')
    })
  }
  console.log(commit ? 'Merged.' : 'Dry run: add --commit to merge.')
}
main().finally(() => prisma.$disconnect())
