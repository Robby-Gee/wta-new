import Link from 'next/link'
import { Chevron } from './Chevron'
import type { Deadline } from '@/lib/deadlines'
import { formatDateTime, timeUntil } from '@/lib/dates'

// Picks you still need to make, for cutoffs in the next 48 hours. Hidden once you've picked.
export function PicksDue({ deadlines }: { deadlines: Deadline[] }) {
  const todo = deadlines.filter(d => d.made < d.required)
  if (todo.length === 0) return null
  const next = todo[0]
  const names = Array.from(new Set(todo.map(d => d.tournamentName)))

  return (
    <details className="card border-l-4 border-l-ink mb-10 group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-lg font-semibold">Picks to make: {names.join(', ')}</span>
          <span className="text-muted">Next cutoff {timeUntil(next.closesAt)}</span>
        </span>
        <Chevron className="h-6 w-6" />
      </summary>
      <ul className="border-t border-line px-5 py-4 space-y-3">
        {todo.map(d => (
          <li key={`${d.tournamentId}-${d.type}`} className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <span className="font-medium">{d.tournamentName}</span>{' '}
              <span className="text-muted">
                {d.type === 'MAIN_DRAW' ? 'main draw' : 'qualifier'}: {d.required - d.made} to pick, closes {formatDateTime(d.closesAt)}
              </span>
            </span>
            <Link href={`/picks/${d.tournamentId}`} className="btn">Make picks</Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
