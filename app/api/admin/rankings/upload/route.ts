import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin'
import { importRankings, MAX_PDF_BYTES, parseRankingsPdf } from '@/lib/rankings-pdf'

export const runtime = 'nodejs'
export const maxDuration = 60

// POST multipart form with "file" (the WTA Singles Numeric PDF) and optional "dryRun=1"
export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a PDF file' }, { status: 400 })
    if (file.size > MAX_PDF_BYTES) return NextResponse.json({ error: 'That file is too large' }, { status: 400 })

    const parsed = await parseRankingsPdf(new Uint8Array(await file.arrayBuffer()))
    const result = await importRankings(parsed, { dryRun: form.get('dryRun') === '1' })
    return NextResponse.json({ forDate: parsed.forDate, players: parsed.players.length, ...result })
  } catch (error) {
    console.error('Rankings upload failed:', error)
    const message = error instanceof Error ? error.message : 'Could not read that PDF'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
