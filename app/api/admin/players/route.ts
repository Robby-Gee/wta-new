import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { getPlayerCost } from '@/lib/scoring'

export async function GET() {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  const players = await prisma.player.findMany({
    orderBy: { wtaRanking: 'asc' },
  })

  return NextResponse.json(players)
}

export async function POST(request: Request) {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  try {
    const { name, country, wtaRanking } = await request.json()

    const cost = getPlayerCost(wtaRanking)

    const player = await prisma.player.create({
      data: {
        name,
        country,
        wtaRanking,
        cost,
      },
    })

    return NextResponse.json(player)
  } catch (error) {
    console.error('Error creating player:', error)
    return NextResponse.json({ error: 'Failed to create player' }, { status: 500 })
  }
}
