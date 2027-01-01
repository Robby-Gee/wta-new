import { prisma } from './prisma'

// The legacy results screens score the 2026 way. Archived seasons are read-only, and 2027 (scoring v2)
// results go through the new import-and-publish flow instead.
export async function legacyResultsBlocked(tournamentId: string): Promise<string | null> {
  const t = await prisma.tournament.findUnique({ where: { id: tournamentId }, include: { season: true } })
  if (!t) return 'Tournament not found'
  if (t.season.status === 'ARCHIVED') return `The ${t.season.year} season is archived and read-only`
  if (t.season.scoringVersion !== 1) return `${t.season.year} results use the new scoring and are entered through the new results screen`
  return null
}
