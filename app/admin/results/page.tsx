'use client'

import { useEffect, useState } from 'react'

type Tournament = { id: string; name: string; level: string; mainPicksCloseAt: string | null; wikipediaTitle: string | null; resultsPublishedAt: string | null; resultsFinal: boolean }
type PickRow = { pickId: string; playerId: string; playerName: string; type: 'MAIN_DRAW' | 'QUALIFIER'; cost: number; wins: number | null; furthest: string | null; points: number; status: string; note?: string }
type MemberRow = { userId: string; name: string; picks: PickRow[]; spent: number; earned: number; net: number; missed: boolean }
type Preview = { members: MemberRow[]; blockers: string[]; unmatchedDrawNames: string[]; finished: boolean; lowestResult: number | null; title: string | null; drawError: string | null; published: boolean; error?: string }
type Override = { wins: number; furthest: string }

const STAGES = ['RR', 'R1', 'R2', 'R3', 'R4', 'QF', 'SF', 'F', 'W']
const STAGE_LABEL: Record<string, string> = { RR: 'Group', R1: 'R1', R2: 'R2', R3: 'R3', R4: 'R4', QF: 'QF', SF: 'Semi', F: 'Runner-up', W: 'Title' }
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export default function AdminResultsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [selected, setSelected] = useState('')
  const [title, setTitle] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [overrides, setOverrides] = useState<Record<string, Override>>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [aliasChoice, setAliasChoice] = useState<Record<string, string>>({})
  const [final, setFinal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetch('/api/admin/tournaments')
      .then(r => (r.ok ? r.json() : []))
      .then((ts: Tournament[]) => setTournaments(ts.filter(t => t.mainPicksCloseAt && new Date(t.mainPicksCloseAt) <= new Date())))
  }, [])

  const t = tournaments.find(x => x.id === selected)

  const call = async (action: 'preview' | 'publish' | 'alias', extra: Record<string, unknown> = {}, ov = overrides) => {
    if (!t) return
    setBusy(true)
    setMessage('')
    const res = await fetch('/api/admin/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tournamentId: t.id, title: title || undefined, overrides: ov, action, final, ...extra }),
    })
    const data = await res.json()
    setBusy(false)
    if (!res.ok) {
      setMessage(data.error || 'Something went wrong')
      return
    }
    setPreview(data)
    if (action === 'preview') setFinal(data.finished)
    if (data.published) setMessage(`Published ${t.name}${final ? ' as final' : ''}. The leaderboard and budgets are updated.`)
  }

  const setOverride = (playerId: string, o: Override | null) => {
    const next = { ...overrides }
    if (o) next[playerId] = o
    else delete next[playerId]
    setOverrides(next)
    return next
  }

  return (
    <div className="max-w-5xl mx-auto py-8 px-4">
      <h1 className="text-3xl font-bold mb-6">Results</h1>

      <div className="bg-white p-6 rounded-lg shadow-md mb-6 space-y-4">
        <label className="block text-sm">
          <span className="font-medium">Tournament</span>
          <select
            className="mt-1 w-full md:w-auto px-3 py-2 border rounded-lg block"
            value={selected}
            onChange={e => {
              const next = tournaments.find(x => x.id === e.target.value)
              setSelected(e.target.value)
              setTitle(next?.wikipediaTitle ?? '')
              setPreview(null)
              setOverrides({})
              setMessage('')
            }}
          >
            <option value="">Choose a tournament…</option>
            {tournaments.map(x => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.resultsFinal ? ' (final)' : x.resultsPublishedAt ? ' (published)' : ''}
              </option>
            ))}
          </select>
          {tournaments.length === 0 && <span className="text-gray-500">Results open once a tournament&apos;s picks have closed.</span>}
        </label>

        {t && (
          <>
            <label className="block text-sm">
              <span className="font-medium">Wikipedia draw page</span>
              <input
                className="mt-1 w-full px-3 py-2 border rounded-lg"
                placeholder={`2027 ${t.name} – Women's singles (or paste the link)`}
                value={title}
                onChange={e => setTitle(e.target.value)}
              />
            </label>
            <button onClick={() => call('preview')} disabled={busy} className="bg-wta-purple text-white px-6 py-2 rounded-lg disabled:opacity-50">
              {busy ? 'Working…' : 'Get results from Wikipedia'}
            </button>
          </>
        )}
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>

      {preview && t && (
        <>
          {preview.drawError && (
            <p role="alert" className="bg-amber-50 border border-amber-300 rounded-lg p-4 mb-4 text-sm">
              Couldn&apos;t use Wikipedia: {preview.drawError}. Try again later, or enter each picked player&apos;s result by hand below.
            </p>
          )}

          {preview.blockers.length > 0 && (
            <section className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4 text-sm">
              <h2 className="font-semibold mb-1">Fix before publishing</h2>
              <ul className="list-disc pl-5">{preview.blockers.map(b => <li key={b}>{b}</li>)}</ul>
            </section>
          )}

          <div className="space-y-4">
            {preview.members.map(m => (
              <section key={m.userId} className="bg-white rounded-lg shadow-md p-4">
                <div className="flex flex-wrap justify-between gap-2 mb-2">
                  <h2 className="font-semibold">{m.name}</h2>
                  <div className="text-sm">
                    Spent {m.spent} · earned {m.earned} · result{' '}
                    <strong className={m.net >= 0 ? 'text-green-700' : 'text-orange-700'}>{signed(m.net)}</strong>
                  </div>
                </div>
                {m.missed ? (
                  <p className="text-sm text-gray-600">
                    No picks: gets the lowest result of anyone who picked ({preview.lowestResult === null ? 'nobody picked, so 0' : signed(preview.lowestResult)}).
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-gray-500 text-left">
                      <tr><th className="font-normal py-1">Player</th><th className="font-normal">Cost</th><th className="font-normal">Wins</th><th className="font-normal">Reached</th><th className="font-normal text-right">Points</th><th /></tr>
                    </thead>
                    <tbody>
                      {m.picks.map(p => {
                        const o = overrides[p.playerId]
                        const isEditing = editing === p.pickId
                        return (
                          <tr key={p.pickId} className="border-t align-top">
                            <td className="py-2">
                              {p.playerName}
                              {p.type === 'QUALIFIER' && <span className="text-gray-500"> (Q)</span>}
                              {p.note && <div className="text-xs text-gray-500">{p.note}</div>}
                              {p.status === 'still-playing' && <div className="text-xs text-blue-700">Still playing</div>}
                              {p.status === 'not-found' && preview.unmatchedDrawNames.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1 items-center text-xs">
                                  <label>
                                    <span className="sr-only">Name in draw</span>
                                    <select className="border rounded px-1 py-0.5" value={aliasChoice[p.playerId] ?? ''}
                                      onChange={e => setAliasChoice({ ...aliasChoice, [p.playerId]: e.target.value })}>
                                      <option value="">She&apos;s listed in the draw as…</option>
                                      {preview.unmatchedDrawNames.map(n => <option key={n} value={n}>{n}</option>)}
                                    </select>
                                  </label>
                                  <button className="underline disabled:opacity-50" disabled={!aliasChoice[p.playerId] || busy}
                                    onClick={() => call('alias', { drawName: aliasChoice[p.playerId], playerId: p.playerId })}>
                                    Match
                                  </button>
                                </div>
                              )}
                            </td>
                            <td>{p.cost}</td>
                            {isEditing ? (
                              <>
                                <td>
                                  <label><span className="sr-only">Wins</span>
                                    <input type="number" min={0} max={8} className="w-14 border rounded px-1" defaultValue={o?.wins ?? p.wins ?? 0} id={`w-${p.pickId}`} />
                                  </label>
                                </td>
                                <td>
                                  <label><span className="sr-only">Reached</span>
                                    <select className="border rounded px-1" defaultValue={o?.furthest ?? p.furthest ?? 'R1'} id={`s-${p.pickId}`}>
                                      {STAGES.map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                                    </select>
                                  </label>
                                </td>
                                <td className="text-right" colSpan={2}>
                                  <button className="underline mr-2" onClick={() => {
                                    const wins = parseInt((document.getElementById(`w-${p.pickId}`) as HTMLInputElement).value, 10) || 0
                                    const furthest = (document.getElementById(`s-${p.pickId}`) as HTMLSelectElement).value
                                    setEditing(null)
                                    call('preview', {}, setOverride(p.playerId, { wins, furthest }))
                                  }}>Use</button>
                                  <button className="underline" onClick={() => setEditing(null)}>Cancel</button>
                                </td>
                              </>
                            ) : (
                              <>
                                <td>{p.wins ?? '—'}</td>
                                <td>{p.furthest ? STAGE_LABEL[p.furthest] : '—'}</td>
                                <td className="text-right font-medium">{p.points}</td>
                                <td className="text-right text-xs">
                                  <button className="underline" onClick={() => setEditing(p.pickId)}>{o ? 'Change' : 'Enter by hand'}</button>
                                  {o && <button className="underline ml-2" onClick={() => call('preview', {}, setOverride(p.playerId, null))}>Use Wikipedia</button>}
                                </td>
                              </>
                            )}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </section>
            ))}
          </div>

          <div className="bg-white p-6 rounded-lg shadow-md mt-6 flex flex-wrap items-center gap-4">
            <label className="text-sm flex items-center gap-2">
              <input type="checkbox" checked={final} onChange={e => setFinal(e.target.checked)} />
              This is the final result (the tournament is over)
            </label>
            <button
              onClick={() => call('publish')}
              disabled={busy || preview.blockers.length > 0}
              className="bg-wta-purple text-white px-6 py-2 rounded-lg disabled:opacity-50"
            >
              {busy ? 'Working…' : t.resultsPublishedAt ? 'Publish again' : 'Publish'}
            </button>
            <span className="text-xs text-gray-500">Publishing updates everyone&apos;s points and budgets. You can publish again to correct it.</span>
          </div>
          <p className="text-xs text-gray-500 mt-4">Results from Wikipedia (CC BY-SA).</p>
        </>
      )}
    </div>
  )
}
