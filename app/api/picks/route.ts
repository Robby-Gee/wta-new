import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { PickError, savePicks } from '@/lib/picks'

// POST { tournamentId, mainDrawPicks: string[], qualifierPicks: string[] }
export async function POST(request: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { tournamentId, mainDrawPicks = [], qualifierPicks = [] } = await request.json()
    const result = await savePicks({
      userId: session.user.id,
      tournamentId,
      mainDraw: mainDrawPicks,
      qualifier: qualifierPicks,
      actorId: session.user.id,
    })
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    if (error instanceof PickError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Error saving picks:', error)
    return NextResponse.json({ error: 'Failed to save picks' }, { status: 500 })
  }
}
