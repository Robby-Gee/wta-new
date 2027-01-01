import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { TOURNAMENT_ALLOWANCE } from '@/lib/scoring'
import { computeCutoffs, isValidTimeZone } from '@/lib/cutoffs'
import { getCurrentSeason } from '@/lib/season'

// GET ?season=2026 (defaults to the current season)
export async function GET(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const year = new URL(request.url).searchParams.get('season')
  const season = year
    ? await prisma.season.findUnique({ where: { year: parseInt(year, 10) } })
    : await getCurrentSeason()
  if (!season) return NextResponse.json({ error: 'Season not found' }, { status: 404 })

  const tournaments = await prisma.tournament.findMany({
    where: { seasonId: season.id },
    orderBy: { startDate: 'asc' },
  })

  return NextResponse.json(tournaments)
}

// POST { name, level, startDate: 'YYYY-MM-DD', endDate, venueTimezone?, drawSize?, wikipediaTitle? }
// Cutoffs are set only when both the start date and the venue timezone are known.
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { name, level, startDate, endDate, venueTimezone, drawSize, wikipediaTitle } = await request.json()

    if (!(level in TOURNAMENT_ALLOWANCE)) {
      return NextResponse.json({ error: 'Invalid level' }, { status: 400 })
    }
    if (venueTimezone && !isValidTimeZone(venueTimezone)) {
      return NextResponse.json({ error: `Unknown timezone ${venueTimezone}` }, { status: 400 })
    }

    const season = await getCurrentSeason()
    const cutoffs = venueTimezone ? computeCutoffs(startDate, venueTimezone) : null

    const tournament = await prisma.tournament.create({
      data: {
        seasonId: season.id,
        name,
        level,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        pointsAllowance: TOURNAMENT_ALLOWANCE[level as keyof typeof TOURNAMENT_ALLOWANCE],
        venueTimezone: venueTimezone || null,
        datesConfirmed: !!cutoffs,
        mainPicksCloseAt: cutoffs?.mainPicksCloseAt ?? null,
        qualifierPicksCloseAt: cutoffs?.qualifierPicksCloseAt ?? null,
        drawSize: drawSize ? parseInt(drawSize, 10) : null,
        wikipediaTitle: wikipediaTitle || null,
      },
    })

    return NextResponse.json(tournament)
  } catch (error) {
    console.error('Error creating tournament:', error)
    return NextResponse.json({ error: 'Failed to create tournament' }, { status: 500 })
  }
}
