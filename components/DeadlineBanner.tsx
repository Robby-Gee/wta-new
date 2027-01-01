import Link from 'next/link'
import type { Deadline } from '@/lib/deadlines'
import { formatDateTime, timeUntil } from '@/lib/dates'

// Shows the next pick cutoffs. Highlights any where the member still has picks to make.
export function DeadlineBanner({ deadlines }: { deadlines: Deadline[] }) {
  if (deadlines.length === 0) return null
  const todo = deadlines.filter(d => d.made < d.required)

  return (
    <section
      aria-label="Pick deadlines"
      className={`rounded-lg p-4 mb-6 border ${todo.length ? 'bg-amber-50 border-amber-300' : 'bg-white border-gray-200'}`}
    >
      <h2 className="font-semibold mb-2">
        {todo.length ? `You have picks to make (${todo.length})` : 'Upcoming pick deadlines'}
      </h2>
      <ul className="space-y-1 text-sm">
        {deadlines.slice(0, 4).map(d => {
          const missing = d.made < d.required
          return (
            <li key={`${d.tournamentId}-${d.type}`} className="flex flex-wrap justify-between gap-2">
              <Link href={`/picks/${d.tournamentId}`} className="font-medium hover:underline">
                {d.tournamentName} · {d.type === 'MAIN_DRAW' ? 'main draw' : 'qualifier'}
              </Link>
              <span className={missing ? 'text-amber-900' : 'text-gray-600'}>
                {d.made}/{d.required} picked · closes {formatDateTime(d.closesAt)} ({timeUntil(d.closesAt)})
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
