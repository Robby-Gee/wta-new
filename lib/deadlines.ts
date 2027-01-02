import { prisma } from './prisma'
import { REQUIRED_PICKS } from './scoring'

export type Deadline = {
  tournamentId: string
  tournamentName: string
  type: 'MAIN_DRAW' | 'QUALIFIER'
  closesAt: Date
  made: number
  required: number
}

// Upcoming pick cutoffs in the current season (soonest first), with how many picks this member has made
export async function getUpcomingDeadlines(userId: string, now: Date = new Date(), withinDays = 14): Promise<Deadline[]> {
  const horizon = new Date(now.getTime() + withinDays * 24 * 60 * 60 * 1000)
  const tournaments = await prisma.tournament.findMany({
    where: {
      season: { status: 'ACTIVE' },
      OR: [{ mainPicksCloseAt: { gt: now, lte: horizon } }, { qualifierPicksCloseAt: { gt: now, lte: horizon } }],
    },
    include: { picks: { where: { userId } } },
    orderBy: { mainPicksCloseAt: 'asc' },
  })

  const out: Deadline[] = []
  for (const t of tournaments) {
    const req = REQUIRED_PICKS[t.level as keyof typeof REQUIRED_PICKS]
    if (t.mainPicksCloseAt && t.mainPicksCloseAt > now && t.mainPicksCloseAt <= horizon) {
      out.push({
        tournamentId: t.id, tournamentName: t.name, type: 'MAIN_DRAW', closesAt: t.mainPicksCloseAt,
        made: t.picks.filter(p => p.pickType === 'MAIN_DRAW').length, required: req.mainDraw,
      })
    }
    if (req.qualifier > 0 && t.qualifierPicksCloseAt && t.qualifierPicksCloseAt > now && t.qualifierPicksCloseAt <= horizon) {
      out.push({
        tournamentId: t.id, tournamentName: t.name, type: 'QUALIFIER', closesAt: t.qualifierPicksCloseAt,
        made: t.picks.filter(p => p.pickType === 'QUALIFIER').length, required: req.qualifier,
      })
    }
  }
  return out.sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime())
}
