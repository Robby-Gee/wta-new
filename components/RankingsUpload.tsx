'use client'

import { useState } from 'react'

type Result = { forDate?: string; players?: number; skipped?: boolean; reason?: string; dryRun?: boolean; matched?: number; updated?: number; created?: number; ambiguous?: string[]; error?: string }

export function RankingsUpload() {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  const send = async (dryRun: boolean) => {
    if (!file) return
    setBusy(true)
    const body = new FormData()
    body.append('file', file)
    if (dryRun) body.append('dryRun', '1')
    const res = await fetch('/api/admin/rankings/upload', { method: 'POST', body })
    setResult(await res.json())
    setBusy(false)
  }

  return (
    <section className="bg-white p-6 rounded-lg shadow-md mb-8">
      <h2 className="font-semibold mb-1">Rankings</h2>
      <p className="text-sm text-gray-600 mb-4">
        Download the WTA&apos;s{' '}
        <a className="underline" href="https://wtafiles.wtatennis.com/pdf/rankings/Singles_Numeric.pdf" target="_blank" rel="noreferrer">
          Singles Numeric PDF
        </a>{' '}
        and upload it here. It&apos;s only imported if it&apos;s newer than the last one. Rankings: WTA.
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        <label className="text-sm">
          <span className="sr-only">Rankings PDF</span>
          <input type="file" accept="application/pdf" onChange={e => { setFile(e.target.files?.[0] ?? null); setResult(null) }} />
        </label>
        <button type="button" disabled={!file || busy} onClick={() => send(true)} className="px-4 py-2 border rounded-lg disabled:opacity-50">
          Check
        </button>
        <button type="button" disabled={!file || busy || !result || !!result.error || !!result.skipped} onClick={() => send(false)}
          className="px-4 py-2 bg-wta-purple text-white rounded-lg disabled:opacity-50">
          {busy ? 'Working…' : 'Import'}
        </button>
      </div>
      {result && (
        <p role="status" className="text-sm mt-3">
          {result.error
            ? `Couldn't use that file: ${result.error}`
            : result.skipped
            ? `Not imported: ${result.reason}`
            : result.dryRun
            ? `Rankings for ${result.forDate}: ${result.players} players. ${result.matched} match existing players, ${result.created} are new${result.ambiguous?.length ? `, ${result.ambiguous.length} need checking` : ''}. Click Import to save.`
            : `Imported rankings for ${result.forDate}: ${result.updated} updated, ${result.created} new.`}
        </p>
      )}
    </section>
  )
}
