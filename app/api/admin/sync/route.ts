import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin'
import { fetchCurrentRankings } from '@/lib/wta-data'

export async function POST(request: Request) {
  const admin = await requireAdmin()

  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const session = admin.session

  const { type } = await request.json()

  try {
    if (type === 'rankings') {
      // Fetch latest rankings from ESPN
      const rankings = await fetchCurrentRankings()

      if (rankings.length === 0) {
        return NextResponse.json({
          success: false,
          error: 'Could not fetch rankings - source may be unavailable',
        }, { status: 500 })
      }

      // Upsert players to preserve existing IDs (and thus picks)
      let updated = 0
      let created = 0

      for (const player of rankings) {
        const existing = await prisma.player.findFirst({
          where: { name: player.name },
        })

        if (existing) {
          await prisma.player.update({
            where: { id: existing.id },
            data: {
              wtaRanking: player.wtaRanking,
              cost: player.cost,
              country: player.country,
            },
          })
          updated++
        } else {
          await prisma.player.create({
            data: player,
          })
          created++
        }
      }

      return NextResponse.json({
        success: true,
        message: `Synced rankings: ${updated} updated, ${created} new players`,
      })
    }

    return NextResponse.json({ error: 'Invalid sync type' }, { status: 400 })
  } catch (error) {
    console.error('Sync error:', error)
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 })
  }
}
