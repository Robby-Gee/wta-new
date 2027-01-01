import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin'
import { syncTournaments } from '@/lib/calendar'
import { getCurrentSeason } from '@/lib/season'

export const maxDuration = 60

// The "Update tournaments" button
export async function POST() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const season = await getCurrentSeason()
  const result = await syncTournaments(season.year)
  return NextResponse.json(result, { status: result.status === 'failed' ? 502 : 200 })
}
