import Link from 'next/link'
import { Chevron } from './Chevron'
import type { EveryoneRow } from '@/lib/everyone'
import { EveryonesPicks } from './EveryonesPicks'

// The most-picked players for a tournament, with everyone's picks tucked away underneath
export function PopularPicks({ tournament, rows, userId, scored, closed }: {
  tournament: { id: string; name: string }
  rows: EveryoneRow[]
  userId: string
  scored: boolean
  closed: boolean
}) {
  const pickers = rows.filter(r => r.picks.length)
  if (!pickers.length) return null
  const counts = new Map<string, { name: string; q: boolean; n: number }>()
  for (const r of pickers) {
    for (const p of r.picks.filter(p => p.pickType === 'MAIN_DRAW')) {
      const key = `${p.playerName}|${p.pickType}`
      const c = counts.get(key) ?? { name: p.playerName, q: p.pickType === 'QUALIFIER', n: 0 }
      c.n++
      counts.set(key, c)
    }
  }
  const top = Array.from(counts.values()).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 5)

  return (
    <section className="mb-12">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl">{tournament.name}: popular main-draw picks</h2>
        <Link href={`/picks/${tournament.id}#everyone`} className="link">Tournament page</Link>
      </div>
      <p className="label mt-1 mb-4">{pickers.length} of {rows.length} members have picked.</p>
      <ol className="space-y-3">
        {top.map(c => (
          <li key={`${c.name}${c.q}`} className="grid grid-cols-[minmax(0,15rem)_1fr_auto] items-center gap-4">
            <span className="truncate font-medium">
              {c.name}{c.q && <span className="text-muted font-normal"> (Q)</span>}
            </span>
            <span aria-hidden className="h-2 rounded-r bg-bar" style={{ width: `${(c.n / pickers.length) * 100}%` }} />
            <span className="text-muted whitespace-nowrap">{c.n} {c.n === 1 ? 'pick' : 'picks'}</span>
          </li>
        ))}
      </ol>
      <details className="mt-5 group">
        <summary className="link cursor-pointer list-none inline-flex items-center gap-2 [&::-webkit-details-marker]:hidden">
          See who everyone picked <Chevron className="h-4 w-4" />
        </summary>
        <div className="mt-4"><EveryonesPicks rows={rows} userId={userId} scored={scored} closed={closed} /></div>
      </details>
    </section>
  )
}
