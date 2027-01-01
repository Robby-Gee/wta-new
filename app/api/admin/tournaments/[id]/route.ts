import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { computeCutoffs, isValidTimeZone } from '@/lib/cutoffs'

// PATCH { startDate?, endDate?, venueTimezone?, drawSize?, wikipediaTitle?, name? }
// A new start date or timezone moves both cutoffs, but never reopens a cutoff that has already passed.
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const t = await prisma.tournament.findUnique({ where: { id: params.id }, include: { season: true } })
    if (!t) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })
    if (t.season.status === 'ARCHIVED') {
      return NextResponse.json({ error: 'That season is archived and read-only' }, { status: 400 })
    }

    const data: Record<string, unknown> = {}
    if (body.name) data.name = body.name
    if (body.endDate) data.endDate = new Date(body.endDate)
    if (body.drawSize !== undefined) data.drawSize = body.drawSize ? parseInt(body.drawSize, 10) : null
    if (body.wikipediaTitle !== undefined) data.wikipediaTitle = body.wikipediaTitle || null

    const startDate: string = body.startDate ?? t.startDate.toISOString().slice(0, 10)
    const tz: string | null = body.venueTimezone ?? t.venueTimezone
    if (tz && !isValidTimeZone(tz)) {
      return NextResponse.json({ error: `Unknown timezone ${tz}` }, { status: 400 })
    }

    const notes: string[] = []
    if (body.startDate || body.venueTimezone) {
      data.startDate = new Date(startDate)
      data.venueTimezone = tz
      if (tz) {
        const now = new Date()
        const next = computeCutoffs(startDate, tz)
        const mainPassed = t.mainPicksCloseAt && t.mainPicksCloseAt <= now
        const qualPassed = t.qualifierPicksCloseAt && t.qualifierPicksCloseAt <= now
        if (mainPassed) notes.push('Main-draw picks had already closed, so that cutoff was kept.')
        else data.mainPicksCloseAt = next.mainPicksCloseAt
        if (qualPassed) notes.push('Qualifier picks had already closed, so that cutoff was kept.')
        else data.qualifierPicksCloseAt = next.qualifierPicksCloseAt
        data.datesConfirmed = true
      }
    }

    const tournament = await prisma.tournament.update({ where: { id: params.id }, data })
    if (notes.length) console.log(`Tournament ${t.name} date change: ${notes.join(' ')}`)
    return NextResponse.json({ ...tournament, notes })
  } catch (error) {
    console.error('Error updating tournament:', error)
    return NextResponse.json({ error: 'Failed to update tournament' }, { status: 500 })
  }
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const t = await prisma.tournament.findUnique({ where: { id: params.id }, include: { season: true, _count: { select: { picks: true } } } })
    if (!t) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })
    if (t.season.status === 'ARCHIVED') {
      return NextResponse.json({ error: 'That season is archived and read-only' }, { status: 400 })
    }
    if (t._count.picks > 0) {
      return NextResponse.json({ error: 'This tournament has picks, so it cannot be deleted' }, { status: 400 })
    }
    await prisma.tournament.delete({ where: { id: params.id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting tournament:', error)
    return NextResponse.json({ error: 'Failed to delete tournament' }, { status: 500 })
  }
}
