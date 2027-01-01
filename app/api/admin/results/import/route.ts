import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { legacyResultsBlocked } from '@/lib/results-guard'
import { getRoundPointsTable } from '@/lib/scoring'
import { fetchWikitext, nameKey, parseDraw, resultToRows, wikiTitleFromInput } from '@/lib/wiki-results'

// POST { tournamentId, url, apply?: boolean }
// Without apply: returns a preview of the results for every picked player.
// With apply: replaces those players' match rows with the imported ones and re-totals points.
export async function POST(request: Request) {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  try {
    const { tournamentId, url, apply } = await request.json()

    const blocked = await legacyResultsBlocked(tournamentId)
    if (blocked) return NextResponse.json({ error: blocked }, { status: 400 })

    const tournament = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: {
        picks: { include: { player: true } },
        matches: true,
      },
    })
    if (!tournament) {
      return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })
    }
    if (!url) {
      return NextResponse.json({ error: 'Wikipedia URL required' }, { status: 400 })
    }

    const results = parseDraw(await fetchWikitext(wikiTitleFromInput(url)))
    if (results.length === 0) {
      return NextResponse.json({ error: 'No draw found on that page' }, { status: 400 })
    }
    const byKey = new Map(results.map(r => [nameKey(r.name), r]))
    const roundPoints = getRoundPointsTable(tournament.level)

    // One entry per picked player
    const players = Array.from(new Map(tournament.picks.map(p => [p.playerId, p.player])).values())
    const preview = players.map(player => {
      const result = byKey.get(nameKey(player.name))
      const rounds = result ? resultToRows(result, tournament.level) : []
      const status = !result
        ? 'not-found'
        : result.exitRound === null
        ? 'in-progress'
        : 'finished'
      return {
        playerId: player.id,
        playerName: player.name,
        status,
        rounds,
        points: rounds.reduce((sum, r) => sum + (roundPoints[r] ?? 0), 0),
        existingRounds: tournament.matches.filter(m => m.playerId === player.id).map(m => m.round),
      }
    })

    if (!apply) {
      return NextResponse.json({ preview })
    }

    // Apply: only players with something to record (not-found players are left untouched)
    const toApply = preview.filter(p => p.rounds.length > 0)
    // Batch everything into as few queries as possible so the transaction stays quick
    const pointsByPlayer = new Map(toApply.map(p => [p.playerId, p.points]))
    const pickUpdates = tournament.picks
      .filter(pk => pointsByPlayer.has(pk.playerId) && pointsByPlayer.get(pk.playerId) !== pk.pointsEarned)
      .map(pk => ({ pick: pk, points: pointsByPlayer.get(pk.playerId)! }))
    const userDiffs = new Map<string, number>()
    for (const { pick, points } of pickUpdates) {
      userDiffs.set(pick.userId, (userDiffs.get(pick.userId) ?? 0) + points - pick.pointsEarned)
    }

    await prisma.$transaction(
      [
        prisma.match.deleteMany({ where: { tournamentId, playerId: { in: toApply.map(p => p.playerId) } } }),
        prisma.match.createMany({
          data: toApply.flatMap(p =>
            p.rounds.map(round => ({
              tournamentId,
              playerId: p.playerId,
              round,
              won: true,
              pointsAwarded: roundPoints[round] ?? 0,
            }))
          ),
        }),
        ...pickUpdates.map(({ pick, points }) =>
          prisma.pick.update({ where: { id: pick.id }, data: { pointsEarned: points } })
        ),
        ...Array.from(userDiffs.entries())
          .filter(([, diff]) => diff !== 0)
          .map(([userId, diff]) =>
            prisma.user.update({ where: { id: userId }, data: { totalPoints: { increment: diff } } })
          ),
      ]
    )

    return NextResponse.json({ preview, applied: toApply.length })
  } catch (error) {
    console.error('Error importing results:', error)
    const message = error instanceof Error ? error.message : 'Failed to import results'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
