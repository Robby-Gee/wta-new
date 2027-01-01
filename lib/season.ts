import { prisma } from './prisma'

export async function getCurrentSeason() {
  const season = await prisma.season.findFirst({ where: { status: 'ACTIVE' }, orderBy: { year: 'desc' } })
  if (!season) throw new Error('No active season')
  return season
}

export async function getSeasonByYear(year: number) {
  return prisma.season.findUnique({ where: { year } })
}

type TournamentTiming = {
  status: string
  mainPicksCloseAt: Date | null
  qualifierPicksCloseAt: Date | null
  resultsPublishedAt: Date | null
  resultsFinal?: boolean
  season?: { status: string } | null
}

export type EventPhase = 'upcoming' | 'open' | 'closed' | 'finished'

// 2027+: worked out from the cutoffs and published results. Archived seasons are always finished.
export function eventPhase(t: TournamentTiming, now: Date = new Date()): EventPhase {
  if (t.season?.status === 'ARCHIVED') return 'finished'
  if (t.resultsFinal) return 'finished'
  if (t.resultsPublishedAt && t.qualifierPicksCloseAt && now >= t.qualifierPicksCloseAt) return 'closed'
  if (!t.mainPicksCloseAt || !t.qualifierPicksCloseAt) return 'upcoming' // dates not confirmed yet
  if (now < t.qualifierPicksCloseAt) return 'open'
  return 'closed'
}

// Has this pick type's cutoff passed? (No cutoff set = not yet open, so treat as not passed.)
export function cutoffPassed(t: TournamentTiming, type: 'MAIN_DRAW' | 'QUALIFIER', now: Date = new Date()): boolean {
  if (t.season?.status === 'ARCHIVED') return true
  const at = type === 'MAIN_DRAW' ? t.mainPicksCloseAt : t.qualifierPicksCloseAt
  return !!at && now >= at
}

// The event "begins" (and pays its budget bonus) when main-draw picks close
export function hasBegun(t: TournamentTiming, now: Date = new Date()): boolean {
  return cutoffPassed(t, 'MAIN_DRAW', now)
}
