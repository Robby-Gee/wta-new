// Everyone's picks for a tournament, grouped by member. Picks are visible as soon as they're saved.
import { prisma } from './prisma'
import { displayName } from './standings'

export type EveryonePick = { id: string; playerName: string; pickType: string; costPaid: number; pointsEarned: number }
export type EveryoneRow = { userId: string; name: string; picks: EveryonePick[] }

export async function getEveryonesPicks(tournamentIds: string[], includeNonPickers: boolean) {
  if (!tournamentIds.length) return new Map<string, EveryoneRow[]>()
  const [picks, members] = await Promise.all([
    prisma.pick.findMany({
      where: { tournamentId: { in: tournamentIds }, user: { hiddenFromLeaderboard: false } },
      select: { id: true, userId: true, tournamentId: true, pickType: true, costPaid: true, pointsEarned: true, player: { select: { name: true } } },
      orderBy: [{ pickType: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.user.findMany({ where: { hiddenFromLeaderboard: false }, select: { id: true, name: true } }),
  ])
  const out = new Map<string, EveryoneRow[]>()
  for (const tid of tournamentIds) {
    const rows = members.map(m => ({
      userId: m.id,
      name: displayName(m),
      picks: picks
        .filter(p => p.tournamentId === tid && p.userId === m.id)
        .map(p => ({ id: p.id, playerName: p.player.name, pickType: p.pickType, costPaid: p.costPaid, pointsEarned: p.pointsEarned })),
    }))
    out.set(
      tid,
      rows
        .filter(r => r.picks.length || includeNonPickers)
        .sort((a, b) => Number(b.picks.length > 0) - Number(a.picks.length > 0) || a.name.localeCompare(b.name))
    )
  }
  return out
}
