// 2027 results: build the check screen from a parsed draw, then publish it in one transaction.
import { prisma } from './prisma'
import { nameKey } from './names'
import { scorePlayer2027, STAGE_BONUS } from './scoring'
import type { ParsedDraw } from './draw'
import { displayName } from './standings'

export const STAGES = ['RR', 'R1', 'R2', 'R3', 'R4', 'QF', 'SF', 'F', 'W'] as const
export type Override = { wins: number; furthest: string }

export type PickRow = {
  pickId: string
  playerId: string
  playerName: string
  type: 'MAIN_DRAW' | 'QUALIFIER'
  cost: number
  wins: number | null
  furthest: string | null
  points: number
  status: 'ok' | 'still-playing' | 'overridden' | 'not-qualifier' | 'did-not-qualify' | 'not-found'
  note?: string
}
export type MemberRow = {
  userId: string
  name: string
  picks: PickRow[]
  spent: number
  earned: number
  net: number
  missed: boolean
}
export type ResultsPreview = {
  tournamentId: string
  members: MemberRow[]
  blockers: string[]
  unmatchedDrawNames: string[] // draw players with no matching player record, for the alias picker
  finished: boolean
  lowestResult: number | null
}

export async function buildPreview(
  tournamentId: string,
  draw: ParsedDraw | null,
  overrides: Record<string, Override> = {}
): Promise<ResultsPreview> {
  const t = await prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId } })
  const level = t.level as keyof typeof STAGE_BONUS
  const [picks, members, aliases, players] = await Promise.all([
    prisma.pick.findMany({ where: { tournamentId }, include: { player: true } }),
    // Members who were in the league when main-draw picks closed; hidden/admin-only accounts aren't in the game
    prisma.user.findMany({
      where: { hiddenFromLeaderboard: false, createdAt: { lte: t.mainPicksCloseAt ?? new Date() } },
      select: { id: true, name: true },
    }),
    prisma.playerAlias.findMany(),
    prisma.player.findMany({ select: { id: true, name: true } }),
  ])

  // Draw players by key, then map player records (by name, then alias) onto them
  const drawByKey = new Map((draw?.players ?? []).map(p => [p.key, p]))
  const keyForPlayer = (id: string, name: string) => {
    const own = nameKey(name)
    if (drawByKey.has(own)) return own
    return aliases.find(a => a.playerId === id && drawByKey.has(a.alias))?.alias ?? null
  }
  const knownKeys = new Set(players.map(p => nameKey(p.name)).concat(aliases.map(a => a.alias)))
  const unmatchedDrawNames = (draw?.players ?? []).filter(p => !knownKeys.has(p.key)).map(p => p.name).sort()

  const blockers: string[] = []
  const memberRows: MemberRow[] = []
  for (const m of members) {
    const mine = picks.filter(p => p.userId === m.id)
    const rows: PickRow[] = mine.map(pick => {
      const base = { pickId: pick.id, playerId: pick.playerId, playerName: pick.player.name, type: pick.pickType, cost: pick.costPaid }
      const o = overrides[pick.playerId]
      if (o) {
        return { ...base, wins: o.wins, furthest: o.furthest, points: scorePlayer2027(level, o.wins, o.furthest), status: 'overridden' as const, note: 'Entered by hand' }
      }
      const key = keyForPlayer(pick.playerId, pick.player.name)
      const dp = key ? drawByKey.get(key) : undefined
      if (!dp) {
        if (pick.pickType === 'QUALIFIER' && draw) {
          return { ...base, wins: 0, furthest: null, points: 0, status: 'did-not-qualify' as const, note: 'Not in the main draw: scores 0' }
        }
        if (!draw) blockers.push(`No draw loaded: enter ${pick.player.name}'s result by hand`)
        else blockers.push(`${pick.player.name} (picked by ${displayName(m)}) isn't in the draw: match her name or enter her result`)
        return { ...base, wins: null, furthest: null, points: 0, status: 'not-found' as const }
      }
      if (pick.pickType === 'QUALIFIER' && !dp.qualifier) {
        return { ...base, wins: dp.wins, furthest: dp.furthest, points: 0, status: 'not-qualifier' as const, note: 'In the main draw but not as a qualifier: scores 0' }
      }
      return {
        ...base,
        wins: dp.wins,
        furthest: dp.furthest,
        points: scorePlayer2027(level, dp.wins, dp.furthest),
        status: dp.stillIn ? ('still-playing' as const) : ('ok' as const),
      }
    })
    const spent = rows.reduce((s, r) => s + r.cost, 0)
    const earned = rows.reduce((s, r) => s + r.points, 0)
    memberRows.push({ userId: m.id, name: displayName(m), picks: rows, spent, earned, net: earned - spent, missed: rows.length === 0 })
  }

  // Missed-pick rule: the lowest result of anyone who picked (0 if nobody picked)
  const pickers = memberRows.filter(r => !r.missed)
  const lowestResult = pickers.length ? Math.min(...pickers.map(r => r.net)) : null
  for (const r of memberRows.filter(r => r.missed)) r.net = lowestResult ?? 0

  memberRows.sort((a, b) => b.net - a.net)
  return { tournamentId, members: memberRows, blockers: Array.from(new Set(blockers)), unmatchedDrawNames, finished: draw?.finished ?? false, lowestResult }
}

// Save everything from a preview in one transaction. Safe to run again to correct results.
export async function publishResults(preview: ResultsPreview, opts: { final: boolean }) {
  if (preview.blockers.length) throw new Error('Fix the problems listed before publishing')
  const { tournamentId } = preview
  const t = await prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId }, include: { season: true } })
  if (t.season.status !== 'ACTIVE') throw new Error('That season is archived')

  const playerResults = new Map<string, { wins: number; furthest: string; points: number; qualifier: boolean }>()
  for (const m of preview.members) {
    for (const p of m.picks) {
      if (p.wins === null || !p.furthest) continue
      playerResults.set(p.playerId, { wins: p.wins, furthest: p.furthest, points: p.status === 'not-qualifier' ? scorePlayer2027(t.level as keyof typeof STAGE_BONUS, p.wins, p.furthest) : p.points, qualifier: p.type === 'QUALIFIER' && p.status !== 'not-qualifier' })
    }
  }

  await prisma.$transaction([
    prisma.playerResult.deleteMany({ where: { tournamentId } }),
    prisma.playerResult.createMany({
      data: Array.from(playerResults.entries()).map(([playerId, r]) => ({
        tournamentId, playerId, wins: r.wins, furthest: r.furthest, points: r.points, cameThroughQualifying: r.qualifier,
      })),
    }),
    ...preview.members.flatMap(m => m.picks.map(p => prisma.pick.update({ where: { id: p.pickId }, data: { pointsEarned: p.points } }))),
    prisma.eventResult.deleteMany({ where: { tournamentId } }),
    prisma.eventResult.createMany({
      data: preview.members.map(m => ({ userId: m.userId, tournamentId, spent: m.spent, earned: m.earned, net: m.net, missed: m.missed })),
    }),
    prisma.tournament.update({ where: { id: tournamentId }, data: { resultsPublishedAt: new Date(), resultsFinal: opts.final } }),
    prisma.syncRun.create({
      data: { job: 'results', status: 'ok', finishedAt: new Date(), rowsChanged: preview.members.length, message: `Published ${t.name}${opts.final ? ' (final)' : ''}` },
    }),
  ])
}
