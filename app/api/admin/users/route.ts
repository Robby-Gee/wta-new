import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'

export async function GET() {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      isAdmin: true,
      hiddenFromLeaderboard: true,
      totalPoints: true,
      startingPoints: true,
      createdAt: true,
      _count: {
        select: { picks: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(users)
}
