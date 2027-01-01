import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { fetchWikitext, parseDraw, wikiTitleFromInput, type ParsedDraw } from '@/lib/draw'
import { buildPreview, publishResults, STAGES, type Override } from '@/lib/results'
import { nameKey } from '@/lib/names'

export const maxDuration = 30

// POST { tournamentId, title?, overrides?, action: 'preview' | 'publish' | 'alias', final?, drawName?, playerId? }
//  preview: fetch the Wikipedia draw and return the check screen
//  publish: same, then save it all in one transaction
//  alias:   record that a name in the draw is one of our players, then preview again
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = await request.json()
  const { tournamentId, action = 'preview' } = body
  const t = await prisma.tournament.findUnique({ where: { id: tournamentId }, include: { season: true } })
  if (!t) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })
  if (t.season.status !== 'ACTIVE') return NextResponse.json({ error: 'That season is archived and read-only' }, { status: 400 })

  // Validate hand-entered results
  const overrides: Record<string, Override> = {}
  for (const [playerId, o] of Object.entries((body.overrides ?? {}) as Record<string, Override>)) {
    const wins = Number(o?.wins)
    if (!Number.isInteger(wins) || wins < 0 || wins > 8 || !STAGES.includes(o?.furthest as (typeof STAGES)[number])) {
      return NextResponse.json({ error: 'Hand-entered results need wins (0-8) and a stage' }, { status: 400 })
    }
    overrides[playerId] = { wins, furthest: o.furthest }
  }

  if (action === 'alias') {
    if (!body.drawName || !body.playerId) return NextResponse.json({ error: 'Choose a name and a player' }, { status: 400 })
    await prisma.playerAlias.upsert({
      where: { alias: nameKey(body.drawName) },
      update: { playerId: body.playerId },
      create: { alias: nameKey(body.drawName), playerId: body.playerId },
    })
  }

  // Fetch the draw. If Wikipedia fails, say so plainly; the admin can still enter results by hand.
  const title = body.title ? wikiTitleFromInput(String(body.title)) : t.wikipediaTitle
  let draw: ParsedDraw | null = null
  let drawError: string | null = null
  if (title) {
    try {
      draw = parseDraw(await fetchWikitext(title), { roundRobin: t.level === 'WTA_FINALS' })
      if (draw.players.length === 0) { drawError = `No draw found on "${title}" yet`; draw = null }
      if (title !== t.wikipediaTitle) await prisma.tournament.update({ where: { id: t.id }, data: { wikipediaTitle: title } })
    } catch (e) {
      drawError = e instanceof Error ? e.message : 'Could not read the Wikipedia page'
      await prisma.syncRun.create({ data: { job: 'results', status: 'failed', finishedAt: new Date(), message: `${t.name}: ${drawError}` } })
    }
  } else {
    drawError = 'No Wikipedia page set for this tournament'
  }

  try {
    const preview = await buildPreview(t.id, draw, overrides)
    if (action === 'publish') {
      await publishResults(preview, { final: !!body.final })
    }
    return NextResponse.json({ ...preview, title, drawError, published: action === 'publish' })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
