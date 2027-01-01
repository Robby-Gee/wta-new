import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { eventPhase, type EventPhase } from '@/lib/season'
import { formatDate, formatDateTime } from '@/lib/dates'

export const dynamic = 'force-dynamic'

const LEVEL_LABEL: Record<string, string> = {
  WTA_500: 'WTA 500',
  WTA_1000: 'WTA 1000',
  GRAND_SLAM: 'Grand Slam',
  WTA_FINALS: 'WTA Finals',
}
const PHASE_LABEL: Record<EventPhase, string> = {
  open: 'Picks open',
  closed: 'In play',
  upcoming: 'Coming up',
  finished: 'Finished',
}

export default async function TournamentsPage({ searchParams }: { searchParams: { season?: string } }) {
  const seasons = await prisma.season.findMany({ orderBy: { year: 'desc' } })
  const season = searchParams.season
    ? seasons.find(s => s.year === parseInt(searchParams.season!, 10))
    : seasons.find(s => s.status === 'ACTIVE') ?? seasons[0]
  if (!season) notFound()

  const tournaments = await prisma.tournament.findMany({
    where: { seasonId: season.id },
    include: { season: true },
    orderBy: { startDate: 'asc' },
  })
  const order: EventPhase[] = ['open', 'closed', 'upcoming', 'finished']
  const groups = order
    .map(phase => ({ phase, items: tournaments.filter(t => eventPhase(t) === phase) }))
    .filter(g => g.items.length)

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-3xl font-bold">Tournaments</h1>
        <nav aria-label="Season" className="flex gap-2">
          {seasons.map(s => (
            <Link
              key={s.id}
              href={`/tournaments?season=${s.year}`}
              aria-current={s.id === season.id ? 'page' : undefined}
              className={`px-3 py-1 rounded border text-sm ${s.id === season.id ? 'bg-wta-purple text-white border-wta-purple' : 'bg-white'}`}
            >
              {s.year}
            </Link>
          ))}
        </nav>
      </div>

      {groups.length === 0 && <p className="text-gray-500 text-center py-8">No tournaments in {season.year} yet.</p>}

      {groups.map(({ phase, items }) => (
        <section key={phase} className="mb-8">
          <h2 className="text-xl font-semibold mb-3">{PHASE_LABEL[phase]}</h2>
          <ul className="space-y-3">
            {(phase === 'finished' ? [...items].reverse() : items).map(t => (
              <li key={t.id} className="bg-white p-4 rounded-lg shadow-md">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-lg">{t.name}</h3>
                    <div className="text-sm text-gray-500">
                      {LEVEL_LABEL[t.level]} · {formatDate(t.startDate)} to {formatDate(t.endDate)}
                    </div>
                    {phase === 'open' && t.mainPicksCloseAt && t.qualifierPicksCloseAt && (
                      <div className="text-sm text-gray-700 mt-1">
                        Main draw closes {formatDateTime(t.mainPicksCloseAt)}
                        {t.level !== 'WTA_FINALS' && <> · qualifier closes {formatDateTime(t.qualifierPicksCloseAt)}</>}
                      </div>
                    )}
                    {phase === 'upcoming' && <div className="text-sm text-gray-500 mt-1">Dates to be confirmed</div>}
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-green-700">+{t.pointsAllowance}</div>
                    {(phase === 'open' || phase === 'closed') && (
                      <Link href={`/picks/${t.id}`} className="text-sm text-wta-purple hover:underline">
                        {phase === 'open' ? 'Make picks →' : 'View picks →'}
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
