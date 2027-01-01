import { NextResponse } from 'next/server'
import { syncTournaments } from '@/lib/calendar'
import { getCurrentSeason } from '@/lib/season'

export const maxDuration = 60
export const dynamic = 'force-dynamic'

// Daily tournament calendar update. Vercel Cron calls this with "Authorization: Bearer $CRON_SECRET".
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const season = await getCurrentSeason()
  const result = await syncTournaments(season.year)
  return NextResponse.json({ status: result.status, rowsChanged: result.rowsChanged })
}
