import { drawPageExists, NO_DRAW_PAGE } from './wiki-page'
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { getPlayerCost, QUALIFIER_COST, REQUIRED_PICKS } from './scoring'
import { cutoffPassed } from './season'
import { getUserBudget } from './standings'
import { drawOptions } from './qualifiers'

export class PickError extends Error {}

type PickType = 'MAIN_DRAW' | 'QUALIFIER'

// Cost from the latest rankings edition on or before `asOf`; falls back to the player's current cost
export async function costAsOf(playerIds: string[], asOf: Date): Promise<Map<string, number>> {
  const [players, rankings] = await Promise.all([
    prisma.player.findMany({ where: { id: { in: playerIds } } }),
    prisma.ranking.findMany({
      where: { playerId: { in: playerIds }, rankingDate: { lte: asOf } },
      orderBy: { rankingDate: 'desc' },
    }),
  ])
  const costs = new Map<string, number>()
  for (const p of players) {
    const latest = rankings.find(r => r.playerId === p.id)
    costs.set(p.id, latest ? getPlayerCost(latest.rank) : p.cost)
  }
  return costs
}

// Save a member's picks for one tournament.
// - Only pick types whose cutoff has not passed can change, unless an admin is entering them (logged).
// - Picks that stay the same keep the cost they were made at.
// - New main-draw picks cost what the player is worth now (or, for admin entry after the cutoff,
//   what she was worth in the last rankings before the cutoff). Qualifier picks cost a flat 3.
export async function savePicks(opts: {
  userId: string
  tournamentId: string
  mainDraw: string[]
  qualifier: string[]
  actorId: string // the member themselves, or the admin entering on their behalf
  asAdmin?: boolean
}) {
  const { userId, tournamentId, actorId, asAdmin = false } = opts
  const mainDraw = Array.from(new Set(opts.mainDraw))
  const qualifier = Array.from(new Set(opts.qualifier))

  const t = await prisma.tournament.findUnique({ where: { id: tournamentId }, include: { season: true } })
  if (!t) throw new PickError('Tournament not found')
  if (t.season.status !== 'ACTIVE') throw new PickError('That season is finished and read-only')
  if (!t.mainPicksCloseAt || !t.qualifierPicksCloseAt) {
    throw new PickError("Picks open once this tournament's dates are confirmed")
  }
  if (!asAdmin && !(await drawPageExists(t.wikipediaTitle))) throw new PickError(NO_DRAW_PAGE)

  const required = REQUIRED_PICKS[t.level as keyof typeof REQUIRED_PICKS]
  if (mainDraw.length > required.mainDraw || qualifier.length > required.qualifier) {
    throw new PickError(`This tournament allows ${required.mainDraw} main-draw and ${required.qualifier} qualifier picks`)
  }
  if (mainDraw.some(id => qualifier.includes(id))) {
    throw new PickError('Each pick must be a different player')
  }

  const existing = await prisma.pick.findMany({ where: { userId, tournamentId } })
  const now = new Date()
  const locked: Record<PickType, boolean> = {
    MAIN_DRAW: cutoffPassed(t, 'MAIN_DRAW', now),
    QUALIFIER: cutoffPassed(t, 'QUALIFIER', now),
  }
  const wanted: Record<PickType, string[]> = { MAIN_DRAW: mainDraw, QUALIFIER: qualifier }

  for (const type of ['MAIN_DRAW', 'QUALIFIER'] as PickType[]) {
    const before = existing.filter(p => p.pickType === type).map(p => p.playerId).sort()
    const after = [...wanted[type]].sort()
    const changed = before.join() !== after.join()
    if (changed && locked[type] && !asAdmin) {
      throw new PickError(`${type === 'MAIN_DRAW' ? 'Main-draw' : 'Qualifier'} picks have closed for ${t.name}`)
    }
  }

  // New picks must come from the actual draw: main-draw picks from the players in it,
  // qualifier picks from the qualifier list (when the Wikipedia draw is available)
  const newMain = mainDraw.filter(id => !existing.some(p => p.playerId === id && p.pickType === 'MAIN_DRAW'))
  const newQualifiers = qualifier.filter(id => !existing.some(p => p.playerId === id && p.pickType === 'QUALIFIER'))
  if ((newMain.length || newQualifiers.length) && !asAdmin) {
    const options = await drawOptions(t.wikipediaTitle)
    if (options.main && newMain.some(id => !options.main!.includes(id))) {
      throw new PickError("That player isn't in the main draw")
    }
    if (options.qualifier && newQualifiers.some(id => !options.qualifier!.includes(id))) {
      throw new PickError("That player isn't a qualifier for this tournament")
    }
  }

  const allIds = [...mainDraw, ...qualifier]
  const found = await prisma.player.count({ where: { id: { in: allIds } } })
  if (found !== allIds.length) throw new PickError('Unknown player')

  // Costs: keep existing; price new ones
  const costDate = asAdmin && locked.MAIN_DRAW ? t.mainPicksCloseAt : now
  const prices = await costAsOf(mainDraw, costDate)
  const rows = [
    ...mainDraw.map(playerId => ({
      playerId,
      pickType: 'MAIN_DRAW' as const,
      costPaid: existing.find(p => p.playerId === playerId && p.pickType === 'MAIN_DRAW')?.costPaid ?? prices.get(playerId)!,
    })),
    ...qualifier.map(playerId => ({
      playerId,
      pickType: 'QUALIFIER' as const,
      costPaid: existing.find(p => p.playerId === playerId && p.pickType === 'QUALIFIER')?.costPaid ?? QUALIFIER_COST,
    })),
  ]

  const existingSpend = existing.reduce((s, p) => s + p.costPaid, 0)
  const budget = (await getUserBudget(userId, t.seasonId, now)) + existingSpend
  const newSpend = rows.reduce((s, r) => s + r.costPaid, 0)
  if (newSpend > budget) throw new PickError(`Not enough budget: these picks cost ${newSpend}, you have ${budget}`)

  await prisma.$transaction(async tx => {
    // Lets the database cutoff rule (prisma/sql/pick-rules.sql) allow a logged admin entry
    if (asAdmin) await tx.$executeRaw`SELECT set_config('app.admin_pick_override', 'on', true)`
    // Only touch picks that actually change, so unchanged picks after a cutoff are left alone
    const same = (a: { playerId: string; pickType: string }, b: { playerId: string; pickType: string }) =>
      a.playerId === b.playerId && a.pickType === b.pickType
    const toDelete = existing.filter(e => !rows.some(r => same(e, r)))
    const toCreate = rows.filter(r => !existing.some(e => same(e, r)))
    if (toDelete.length) await tx.pick.deleteMany({ where: { id: { in: toDelete.map(p => p.id) } } })
    if (toCreate.length) {
      await tx.pick.createMany({
        data: toCreate.map(r => ({ ...r, userId, tournamentId, enteredById: asAdmin ? actorId : null })),
      })
    }
    if (asAdmin) {
      await tx.pickAudit.create({
        data: {
          tournamentId,
          userId,
          actorId,
          action: 'admin-set-picks',
          detail: {
            before: existing.map(p => ({ playerId: p.playerId, type: p.pickType, cost: p.costPaid })),
            after: rows.map(r => ({ playerId: r.playerId, type: r.pickType, cost: r.costPaid })),
            afterCutoff: locked.MAIN_DRAW || locked.QUALIFIER,
          } as Prisma.InputJsonValue,
        },
      })
    }
  })

  return { spent: newSpend, budgetLeft: budget - newSpend }
}
