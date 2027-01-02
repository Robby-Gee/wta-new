import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { eventPhase } from '@/lib/season'
import { formatDateTime } from '@/lib/dates'
import { LEVEL_LABEL, dateRange, signed } from '@/lib/labels'
import { SeasonSwitch } from '@/components/SeasonSwitch'
import { drawPageExists } from '@/lib/wiki-page'

export const dynamic = 'force-dynamic'

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'GRAND_SLAM', label: 'Grand Slam' },
  { key: 'WTA_1000', label: 'WTA 1000' },
  { key: 'WTA_500', label: 'WTA 500' },
  { key: 'WTA_FINALS', label: 'WTA Finals' },
]

export default async function TournamentsPage({ searchParams }: { searchParams: { season?: string; level?: string } }) {
  const session = await getServerSession(authOptions)
  const userId = session?.user?.id ?? ''
  const seasons = await prisma.season.findMany({ orderBy: { year: 'desc' } })
  const season = searchParams.season
    ? seasons.find(s => s.year === parseInt(searchParams.season!, 10))
    : seasons.find(s => s.status === 'ACTIVE') ?? seasons[0]
  if (!season) notFound()
  const level = FILTERS.some(f => f.key === searchParams.level) ? searchParams.level ?? '' : ''

  const tournaments = await prisma.tournament.findMany({
    where: { seasonId: season.id, ...(level ? { level: level as never } : {}) },
    include: { season: true, picks: { where: { userId } }, eventResults: { where: { userId } } },
    orderBy: { startDate: 'asc' },
  })
  const active = tournaments.filter(t => ['open', 'closed'].includes(eventPhase(t)))
  const hasPage = new Map(await Promise.all(active.filter(t => eventPhase(t) === 'open').map(async t => [t.id, await drawPageExists(t.wikipediaTitle)] as const)))
  const upcoming = tournaments.filter(t => eventPhase(t) === 'upcoming')
  const finished = tournaments.filter(t => eventPhase(t) === 'finished').reverse()
  const href = (lv: string) => `/tournaments?season=${season.year}${lv ? `&level=${lv}` : ''}`

  return (
    <>
      <div className="band">
        <div className="wrap flex flex-col gap-6 py-10 md:flex-row md:items-end md:justify-between md:py-14">
          <div className="flex flex-col gap-4">
            <h1 className="text-3xl sm:text-[2.6rem] leading-tight">{season.year} tournaments</h1>
            <SeasonSwitch seasons={seasons.map(s => s.year)} current={season.year} basePath="/tournaments" />
          </div>
          <nav aria-label="Level" className="flex flex-wrap gap-2">
            {FILTERS.map(f => (
              <Link
                key={f.key}
                href={href(f.key)}
                aria-current={f.key === level ? 'page' : undefined}
                className={`rounded-md border px-4 py-2 font-medium ${f.key === level ? 'bg-ink text-white border-ink' : 'bg-white border-line hover:border-muted/60'}`}
              >
                {f.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <div className="wrap py-10 space-y-14">
        {active.length > 0 && (
          <section>
            <h2 className="text-2xl mb-5">Active</h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {active.map(t => {
                const open = eventPhase(t) === 'open'
                return (
                  <li key={t.id} className="card p-6">
                    <h3 className="text-lg">{t.name}</h3>
                    <p className="text-muted">{LEVEL_LABEL[t.level]}</p>
                    <p className="text-muted">{dateRange(t.startDate, t.endDate)}</p>
                    <p className="mt-4">Budget bonus <strong className="font-semibold">+{t.pointsAllowance}</strong></p>
                    {open && t.mainPicksCloseAt && (
                      <p className="text-sm text-muted mt-1">
                        {t.mainPicksCloseAt > new Date() ? `Closes ${formatDateTime(t.mainPicksCloseAt)}` : `Qualifier closes ${formatDateTime(t.qualifierPicksCloseAt!)}`}
                      </p>
                    )}
                    <Link href={`/picks/${t.id}`} className="link inline-block mt-4">
                      {open ? (hasPage.get(t.id) === false ? 'Picks open when the draw is out' : t.picks.length ? 'Change picks' : 'Make picks') : 'View picks'}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {upcoming.length > 0 && (
          <section>
            <h2 className="text-2xl mb-5">Coming up</h2>
            <EventTable rows={upcoming.map(t => ({ t, right: t.datesConfirmed ? 'Dates confirmed' : 'Dates to be confirmed' }))} rightLabel="" />
          </section>
        )}

        {finished.length > 0 && (
          <section>
            <h2 className="text-2xl mb-5">Completed</h2>
            <EventTable
              rows={finished.map(t => {
                const r = t.eventResults[0]
                return { t, right: r ? signed(r.net) : '—', tone: r ? (r.net > 0 ? 'text-gain' : r.net < 0 ? 'text-loss' : '') : 'text-muted' }
              })}
              rightLabel="Your net"
            />
          </section>
        )}

        {tournaments.length === 0 && <p className="text-muted">No tournaments here yet.</p>}
      </div>
    </>
  )
}

function EventTable({ rows, rightLabel }: { rows: { t: { id: string; name: string; level: string; startDate: Date; endDate: Date; pointsAllowance: number }; right: string; tone?: string }[]; rightLabel: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-line">
            <th className="table-head py-3 pr-4">Dates</th>
            <th className="table-head py-3 pr-4">Tournament</th>
            <th className="table-head py-3 pr-4 hidden sm:table-cell">Level</th>
            <th className="table-head py-3 pr-4 text-right hidden sm:table-cell">Budget bonus</th>
            <th className="table-head py-3 text-right">{rightLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ t, right, tone }) => {
            const slam = t.level === 'GRAND_SLAM'
            return (
              <tr key={t.id} className="border-b border-line">
                <td className="py-4 pr-4 text-muted whitespace-nowrap">{dateRange(t.startDate, t.endDate)}</td>
                <td className={`py-4 pr-4 ${slam ? 'font-semibold' : ''}`}>{t.name}</td>
                <td className={`py-4 pr-4 hidden sm:table-cell ${slam ? 'font-semibold' : ''}`}>{LEVEL_LABEL[t.level]}</td>
                <td className="py-4 pr-4 text-right hidden sm:table-cell">+{t.pointsAllowance}</td>
                <td className={`py-4 text-right font-medium ${tone ?? 'text-muted font-normal'}`}>{right}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
