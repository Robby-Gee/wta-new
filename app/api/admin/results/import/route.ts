import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getRoundPointsTable } from '@/lib/scoring'
import { fetchWikitext, nameKey, parseDraw, resultToRows, wikiTitleFromInput } from '@/lib/wiki-results'

// POST { tournamentId, url, apply?: boolean }
// Without apply: returns a preview of the results for every picked player.
// With apply: replaces those players' match rows with the imported ones and re-totals points.
export async function POST(request: Request) {
  const session = await getServerSession(authOptions)

  if (!session?.user.isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { tournamentId, url, apply } = await request.json()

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
    await prisma.$transaction(async tx => {
      for (const p of toApply) {
        await tx.match.deleteMany({ where: { tournamentId, playerId: p.playerId } })
        await tx.match.createMany({
          data: p.rounds.map(round => ({
            tournamentId,
            playerId: p.playerId,
            round,
            won: true,
            pointsAwarded: roundPoints[round] ?? 0,
          })),
        })
        const picks = tournament.picks.filter(pk => pk.playerId === p.playerId)
        for (const pick of picks) {
          const diff = p.points - pick.pointsEarned
          if (diff === 0) continue
          await tx.pick.update({ where: { id: pick.id }, data: { pointsEarned: p.points } })
          await tx.user.update({ where: { id: pick.userId }, data: { totalPoints: { increment: diff } } })
        }
      }
    })

    return NextResponse.json({ preview, applied: toApply.length })
  } catch (error) {
    console.error('Error importing results:', error)
    const message = error instanceof Error ? error.message : 'Failed to import results'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
