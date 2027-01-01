import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { cutoffPassed } from '@/lib/season'
import { displayName, getSeasonStandings, rankOf } from '@/lib/standings'
import { LEVEL_LABEL, signed } from '@/lib/labels'

export const dynamic = 'force-dynamic'

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`
}
const SORTS = [
  { key: 'latest', label: 'Latest' },
  { key: 'best', label: 'Best' },
  { key: 'worst', label: 'Worst' },
]

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: { userId: string }
  searchParams: { season?: string; sort?: string }
}) {
  const session = await getServerSession(authOptions)
  const season = searchParams.season
    ? await prisma.season.findUnique({ where: { year: parseInt(searchParams.season, 10) } })
    : await prisma.season.findFirst({ where: { status: 'ACTIVE' }, orderBy: { year: 'desc' } })
  if (!season) notFound()

  const user = await prisma.user.findUnique({ where: { id: params.userId }, select: { id: true, name: true, hiddenFromLeaderboard: true } })
  if (!user || user.hiddenFromLeaderboard) notFound()

  const isOwn = session?.user?.id === user.id
  const [standings, tournaments] = await Promise.all([
    getSeasonStandings(season.id),
    prisma.tournament.findMany({
      where: { seasonId: season.id },
      include: { season: true, picks: { where: { userId: user.id }, include: { player: true } }, eventResults: { where: { userId: user.id } } },
      orderBy: { startDate: 'desc' },
    }),
  ])
  const rank = rankOf(standings, user.id)
  const me = standings.find(s => s.userId === user.id)
  const archived = season.status === 'ARCHIVED'

  // Other members' picks stay hidden until that pick type's cutoff has passed
  const rows = tournaments
    .map(t => {
      const picks = t.picks.filter(p => isOwn || cutoffPassed(t, p.pickType))
      const result = t.resultsPublishedAt || archived ? t.eventResults[0] : undefined
      return { t, picks, hidden: t.picks.length - picks.length, result }
    })
    .filter(r => r.picks.length || r.hidden || r.result)

  const scored = rows.filter(r => r.result)
  const picksShown = scored.flatMap(r => r.picks)
  const earned = scored.reduce((s, r) => s + (r.result?.earned ?? 0), 0)
  const stats = [
    { label: 'Tournaments', value: scored.filter(r => !r.result?.missed).length },
    { label: 'Picks', value: picksShown.length },
    { label: 'Earned per event', value: scored.length ? (Math.round((earned / scored.length) * 10) / 10).toString() : '—' },
    { label: 'Picks that scored', value: picksShown.length ? `${Math.round((picksShown.filter(p => p.pointsEarned > 0).length / picksShown.length) * 100)}%` : '—' },
  ]

  const most = new Map<string, { name: string; count: number; points: number }>()
  for (const p of picksShown) {
    const m = most.get(p.playerId) ?? { name: p.player.name, count: 0, points: 0 }
    m.count++
    m.points += p.pointsEarned
    most.set(p.playerId, m)
  }
  const mostPicked = Array.from(most.values()).sort((a, b) => b.count - a.count || b.points - a.points).slice(0, 5)
  const best = scored.reduce<(typeof scored)[number] | null>((b, r) => (!b || (r.result!.earned > b.result!.earned) ? r : b), null)

  const sort = SORTS.some(s => s.key === searchParams.sort) ? searchParams.sort! : 'latest'
  const history = [...rows].sort((a, b) =>
    sort === 'best' ? (b.result?.net ?? -999) - (a.result?.net ?? -999) : sort === 'worst' ? (a.result?.net ?? 999) - (b.result?.net ?? 999) : 0
  )
  const listNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0])

  return (
    <>
      <div className="band">
        <div className="wrap py-10 md:py-14">
          <Link href={`/leaderboard?season=${season.year}`} className="link">Back to leaderboard</Link>
          <div className="mt-6 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-3xl sm:text-[2.6rem] leading-tight">{displayName(user)}</h1>
              <p className="text-muted mt-2">
                {season.year}: {rank ? `${ordinal(rank)} of ${standings.length}` : 'not ranked'} · <span className="text-ink font-medium">{me?.leaguePoints ?? season.startingPoints} pts</span>
              </p>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10">
              {stats.map(s => (
                <div key={s.label}><dt className="label">{s.label}</dt><dd className="text-2xl font-medium mt-1">{s.value}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <div className="wrap py-10 space-y-14">
        {scored.length > 0 && (
          <div className="grid gap-12 lg:grid-cols-[1fr_22rem]">
            <section>
              <h2 className="text-2xl mb-5">Most picked</h2>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-line">
                    <th className="table-head py-3 pr-4">Player</th>
                    <th className="table-head py-3 pr-4 text-right">Picked</th>
                    <th className="table-head py-3 text-right">Points earned</th>
                  </tr>
                </thead>
                <tbody>
                  {mostPicked.map(m => (
                    <tr key={m.name} className="border-b border-line">
                      <td className="py-3 pr-4 font-medium">{m.name}</td>
                      <td className="py-3 pr-4 text-right">{m.count}</td>
                      <td className="py-3 text-right">{m.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            {best?.result && (
              <section>
                <h2 className="text-2xl mb-5">Best tournament</h2>
                <div className="card p-6">
                  <p className="font-semibold text-lg">{best.t.name}</p>
                  <p className="text-4xl font-medium mt-2">{best.result.earned}</p>
                  <p className="text-muted mt-1">points from {listNames(best.picks.map(p => p.player.name))}</p>
                </div>
              </section>
            )}
          </div>
        )}

        <section>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <h2 className="text-2xl">Tournament history</h2>
            <nav aria-label="Sort" className="flex gap-2">
              {SORTS.map(s => (
                <Link
                  key={s.key}
                  href={`/leaderboard/${user.id}?season=${season.year}&sort=${s.key}`}
                  aria-current={s.key === sort ? 'page' : undefined}
                  className={`rounded-md border px-3 py-1.5 text-sm font-medium ${s.key === sort ? 'bg-ink text-white border-ink' : 'bg-white border-line'}`}
                >
                  {s.label}
                </Link>
              ))}
            </nav>
          </div>
          {history.length === 0 ? (
            <p className="text-muted">Nothing yet this season.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-line">
                    <th className="table-head py-3 pr-4">Tournament</th>
                    <th className="table-head py-3 pr-4">Picks, cost then points</th>
                    <th className="table-head py-3 pr-4 text-right">Spent</th>
                    <th className="table-head py-3 pr-4 text-right">Earned</th>
                    <th className="table-head py-3 text-right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map(({ t, picks, hidden, result }) => (
                    <tr key={t.id} className="border-b border-line align-top">
                      <td className="py-4 pr-4">
                        <div className="font-semibold">{t.name}</div>
                        <div className="text-sm text-muted">{LEVEL_LABEL[t.level]}</div>
                      </td>
                      <td className="py-4 pr-4 text-sm">
                        {picks.map(p => (
                          <div key={p.id}>
                            {p.player.name}
                            {p.pickType === 'QUALIFIER' && <span className="text-muted"> (Q)</span>}{' '}
                            <span className="text-muted">{p.costPaid}</span>
                            {result && <> → <span className={p.pointsEarned > 0 ? 'font-semibold' : 'text-muted'}>{p.pointsEarned}</span></>}
                          </div>
                        ))}
                        {hidden > 0 && <div className="text-muted italic">{hidden} pick{hidden > 1 ? 's' : ''} hidden until the cutoff</div>}
                        {result?.missed && <div className="text-muted italic">No picks: lowest result applied</div>}
                      </td>
                      <td className="py-4 pr-4 text-right">{result ? result.spent : ''}</td>
                      <td className="py-4 pr-4 text-right">{result ? result.earned : ''}</td>
                      <td className={`py-4 text-right font-semibold ${result ? (result.net > 0 ? 'text-gain' : result.net < 0 ? 'text-loss' : '') : 'text-muted font-normal'}`}>
                        {result ? signed(result.net) : 'pending'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
