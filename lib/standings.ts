import { prisma } from './prisma'
import { hasBegun } from './season'

export type Standing = {
  userId: string
  name: string
  leaguePoints: number
  budget: number
  earned: number
  spent: number
  eventsPlayed: number
}

// League points = starting points + sum of published event results (earned - spent, or the missed-pick result).
// Budget = starting points + bonuses of events that have begun + published results - spend on unpublished events.
export async function getSeasonStandings(seasonId: string, now: Date = new Date()): Promise<Standing[]> {
  const season = await prisma.season.findUniqueOrThrow({ where: { id: seasonId } })
  const [users, tournaments] = await Promise.all([
    prisma.user.findMany({
      where: { hiddenFromLeaderboard: false },
      include: {
        eventResults: { where: { tournament: { seasonId } } },
        picks: { where: { tournament: { seasonId } } },
      },
    }),
    prisma.tournament.findMany({ where: { seasonId }, include: { season: true } }),
  ])
  const published = new Set(
    tournaments.filter(t => season.status === 'ARCHIVED' || t.resultsPublishedAt).map(t => t.id)
  )
  const bonuses = tournaments.filter(t => hasBegun(t, now)).reduce((s, t) => s + t.pointsAllowance, 0)

  return users
    .map(u => {
      const results = u.eventResults.filter(r => published.has(r.tournamentId))
      const net = results.reduce((s, r) => s + r.net, 0)
      const pendingSpend = u.picks.filter(p => !published.has(p.tournamentId)).reduce((s, p) => s + p.costPaid, 0)
      return {
        userId: u.id,
        name: displayName(u),
        leaguePoints: season.startingPoints + net,
        budget: season.startingPoints + bonuses + net - pendingSpend,
        earned: results.reduce((s, r) => s + r.earned, 0),
        spent: results.reduce((s, r) => s + r.spent, 0) + pendingSpend,
        eventsPlayed: results.filter(r => !r.missed).length,
      }
    })
    .sort((a, b) => b.leaguePoints - a.leaguePoints || a.name.localeCompare(b.name))
}

// Tied members share a rank (1, 2, 2, 4)
export function rankOf(standings: Standing[], userId: string): number {
  const me = standings.find(s => s.userId === userId)
  return me ? 1 + standings.filter(s => s.leaguePoints > me.leaguePoints).length : 0
}

export async function getUserBudget(userId: string, seasonId: string, now: Date = new Date()): Promise<number> {
  const season = await prisma.season.findUniqueOrThrow({ where: { id: seasonId } })
  const [tournaments, results, picks] = await Promise.all([
    prisma.tournament.findMany({ where: { seasonId }, include: { season: true } }),
    prisma.eventResult.findMany({ where: { userId, tournament: { seasonId } } }),
    prisma.pick.findMany({ where: { userId, tournament: { seasonId } } }),
  ])
  const published = new Set(tournaments.filter(t => t.resultsPublishedAt).map(t => t.id))
  const bonuses = tournaments.filter(t => hasBegun(t, now)).reduce((s, t) => s + t.pointsAllowance, 0)
  const net = results.filter(r => published.has(r.tournamentId)).reduce((s, r) => s + r.net, 0)
  const pendingSpend = picks.filter(p => !published.has(p.tournamentId)).reduce((s, p) => s + p.costPaid, 0)
  return season.startingPoints + bonuses + net - pendingSpend
}

// Never fall back to the email address: other members must not see it
export function displayName(u: { name: string | null }): string {
  return u.name?.trim() || 'Unnamed member'
}
