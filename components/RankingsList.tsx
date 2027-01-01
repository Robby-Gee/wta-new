'use client'

import { useState } from 'react'

export type RankedRow = { id: string; name: string; country: string | null; rank: number; cost: number; change?: number | null }

const PAGE = 100

// Searchable rankings table: top 100 by default, search for anyone else
export function RankingsList({ rows, showChange }: { rows: RankedRow[]; showChange: boolean }) {
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const needle = q.trim().toLowerCase()
  const matches = needle ? rows.filter(r => r.name.toLowerCase().includes(needle) || r.country?.toLowerCase() === needle) : rows
  const shown = matches.slice(0, needle ? 200 : limit)

  return (
    <section>
      <label className="block max-w-md mb-6">
        <span className="label block mb-1">Search players</span>
        <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="Name or country code" />
      </label>
      <table className="w-full">
        <thead>
          <tr className="border-b border-line">
            <th className="table-head py-3 pr-3 w-16">Rank</th>
            <th className="table-head py-3 pr-3">Player</th>
            {showChange && <th className="table-head py-3 pr-3 text-right hidden sm:table-cell">Change</th>}
            <th className="table-head py-3 text-right">Cost</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(r => (
            <tr key={r.id} className="border-b border-line">
              <td className="py-3 pr-3 text-muted">{r.rank}</td>
              <td className="py-3 pr-3">
                <span className="font-medium">{r.name}</span>
                {r.country && <span className="text-muted text-sm"> {r.country}</span>}
              </td>
              {showChange && (
                <td className="py-3 pr-3 text-right hidden sm:table-cell">
                  {r.change === null ? (
                    <span className="text-muted text-sm">new</span>
                  ) : r.change ? (
                    <span className={r.change > 0 ? 'text-gain' : 'text-loss'}>
                      <span aria-hidden="true">{r.change > 0 ? '▲' : '▼'}</span>
                      <span className="sr-only">{r.change > 0 ? 'up' : 'down'}</span> {Math.abs(r.change)}
                    </span>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
              )}
              <td className="py-3 text-right text-lg font-semibold">{r.cost}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {needle && matches.length === 0 && <p className="text-muted mt-4">No players match “{q}”.</p>}
      {!needle && matches.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE)} className="btn-quiet mt-6">
          Show the next {Math.min(PAGE, matches.length - limit)}
        </button>
      )}
      <p className="label mt-4">{matches.length} players{needle ? ' match' : ' ranked'}.</p>
    </section>
  )
}
