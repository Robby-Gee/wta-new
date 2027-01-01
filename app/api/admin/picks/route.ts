import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { PickError, savePicks } from '@/lib/picks'

// GET ?tournamentId=... : every member's picks for a tournament (admin only)
export async function GET(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const tournamentId = new URL(request.url).searchParams.get('tournamentId')
  if (!tournamentId) {
    return NextResponse.json({ error: 'Tournament ID required' }, { status: 400 })
  }

  const picks = await prisma.pick.findMany({
    where: { tournamentId },
    include: {
      player: true,
      user: { select: { id: true, name: true } },
      enteredBy: { select: { id: true, name: true } },
    },
    orderBy: { player: { wtaRanking: 'asc' } },
  })

  return NextResponse.json(picks)
}

// POST { userId, tournamentId, mainDrawPicks, qualifierPicks }
// Enter picks for a member, including after the cutoff. Every entry is logged in PickAudit.
export async function POST(request: Request) {
  const admin = await requireAdmin()
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { userId, tournamentId, mainDrawPicks = [], qualifierPicks = [] } = await request.json()
    const member = await prisma.user.findUnique({ where: { id: userId } })
    if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })

    const result = await savePicks({
      userId,
      tournamentId,
      mainDraw: mainDrawPicks,
      qualifier: qualifierPicks,
      actorId: admin.userId,
      asAdmin: true,
    })
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    if (error instanceof PickError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Error saving picks for member:', error)
    return NextResponse.json({ error: 'Failed to save picks' }, { status: 500 })
  }
}
