import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { getPlayerCost } from '@/lib/scoring'

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  try {
    const { name, country, wtaRanking } = await request.json()

    const player = await prisma.player.update({
      where: { id: params.id },
      data: {
        name,
        country,
        wtaRanking,
        cost: getPlayerCost(wtaRanking),
      },
    })

    return NextResponse.json(player)
  } catch (error) {
    console.error('Error updating player:', error)
    return NextResponse.json({ error: 'Failed to update player' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  try {
    // Delete related records first
    await prisma.pick.deleteMany({
      where: { playerId: params.id },
    })
    await prisma.match.deleteMany({
      where: { playerId: params.id },
    })

    // Delete the player
    await prisma.player.delete({
      where: { id: params.id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting player:', error)
    return NextResponse.json({ error: 'Failed to delete player' }, { status: 500 })
  }
}
