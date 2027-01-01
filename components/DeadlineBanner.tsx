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
      className={`card p-5 mb-10 ${todo.length ? 'border-l-4 border-l-ink' : ''}`}
    >
      <h2 className="text-lg mb-2">
        {todo.length ? `You have picks to make (${todo.length})` : 'Upcoming pick deadlines'}
      </h2>
      <ul className="space-y-1 text-sm">
        {deadlines.slice(0, 4).map(d => {
          const missing = d.made < d.required
          return (
            <li key={`${d.tournamentId}-${d.type}`} className="flex flex-wrap justify-between gap-2">
              <Link href={`/picks/${d.tournamentId}`} className="link">
                {d.tournamentName} · {d.type === 'MAIN_DRAW' ? 'main draw' : 'qualifier'}
              </Link>
              <span className={missing ? 'text-ink' : 'text-muted'}>
                {d.made}/{d.required} picked · closes {formatDateTime(d.closesAt)} ({timeUntil(d.closesAt)})
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
