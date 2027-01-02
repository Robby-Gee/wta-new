import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getCurrentSeason, eventPhase } from '@/lib/season'
import { displayName, getSeasonStandings, rankOf } from '@/lib/standings'
import { getUpcomingDeadlines } from '@/lib/deadlines'
import { DeadlineBanner } from '@/components/DeadlineBanner'
import { NetChart, type NetBar } from '@/components/NetChart'
import { LEVEL_LABEL, dateRange, signed } from '@/lib/labels'
import { formatDateTime } from '@/lib/dates'
import { getEveryonesPicks } from '@/lib/everyone'
import { EveryonesPicks } from '@/components/EveryonesPicks'

export const dynamic = 'force-dynamic'

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`
}

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')
  const userId = session.user.id

  const season = await getCurrentSeason()
  const [standings, deadlines, tournaments, lastSeason] = await Promise.all([
    getSeasonStandings(season.id),
    getUpcomingDeadlines(userId),
    prisma.tournament.findMany({
      where: { seasonId: season.id },
      include: {
        season: true,
        picks: { where: { userId }, include: { player: true } },
        eventResults: { where: { userId } },
      },
      orderBy: { startDate: 'asc' },
    }),
    prisma.season.findFirst({ where: { status: 'ARCHIVED' }, orderBy: { year: 'desc' } }),
  ])
  // Last season's champion: one grouped query instead of rebuilding the whole old leaderboard
  let lastChampion: { name: string; leaguePoints: number } | null = null
  if (lastSeason) {
    const [top] = await prisma.eventResult.groupBy({
      by: ['userId'],
      where: { tournament: { seasonId: lastSeason.id }, user: { hiddenFromLeaderboard: false } },
      _sum: { net: true },
      orderBy: { _sum: { net: 'desc' } },
      take: 1,
    })
    const u = top ? await prisma.user.findUnique({ where: { id: top.userId }, select: { name: true } }) : null
    if (top && u) lastChampion = { name: displayName(u), leaguePoints: lastSeason.startingPoints + (top._sum.net ?? 0) }
  }

  const me = standings.find(s => s.userId === userId)
  // Members on the leaderboard get their budget from the standings; hidden accounts work it out separately
  const budget = me?.budget ?? (await import('@/lib/standings').then(m => m.getUserBudget(userId, season.id)))
  const rank = rankOf(standings, userId)
  const published = tournaments.filter(t => t.resultsPublishedAt)
  const net = published.reduce((s, t) => s + (t.eventResults[0]?.net ?? 0), 0)

  let headline: string
  if (!me) headline = `${season.year} season`
  else if (published.length === 0) {
    const first = tournaments.find(t => eventPhase(t) !== 'finished')
    headline = `Everyone starts on ${season.startingPoints}${first ? `. ${first.name} is first up` : ''}`
  } else if (rank === 1) {
    const gap = standings.length > 1 ? me.leaguePoints - standings[1].leaguePoints : 0
    headline = gap > 0 ? `You lead by ${gap}` : 'You’re joint top'
  } else {
    const ahead = standings.filter(s => s.leaguePoints > me.leaguePoints).slice(-1)[0]
    const gap = ahead.leaguePoints - me.leaguePoints
    headline = gap > 0 ? `You’re ${ordinal(rank)}, ${gap} point${gap === 1 ? '' : 's'} behind ${ahead.name}` : `You’re level with ${ahead.name}`
  }

  const bars: NetBar[] = published
    .filter(t => t.eventResults[0])
    .map(t => ({
      id: t.id,
      name: t.name,
      level: LEVEL_LABEL[t.level],
      month: t.startDate.toLocaleDateString('en-GB', { month: 'short', timeZone: 'Europe/London' }),
      spent: t.eventResults[0].spent,
      earned: t.eventResults[0].earned,
      net: t.eventResults[0].net,
      missed: t.eventResults[0].missed,
    }))

  const active = tournaments.filter(t => ['open', 'closed'].includes(eventPhase(t)))
  // While a tournament is open or being played, show what everyone has picked
  const everyone = await getEveryonesPicks(active.map(t => t.id), true)
  const top5 = standings.slice(0, 5)
  const showMe = me && standings.indexOf(me) >= 5

  return (
    <>
      <div className="band">
        <div className="wrap py-10 md:py-14">
          <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <h1 className="text-3xl leading-tight sm:text-[2.6rem] max-w-xl">{headline}</h1>
            <dl className="grid grid-cols-3 gap-6 sm:gap-10">
              <div><dt className="label">Budget left</dt><dd className="text-3xl font-medium mt-1">{budget}</dd></div>
              <div><dt className="label">League points</dt><dd className="text-3xl font-medium mt-1">{me?.leaguePoints ?? season.startingPoints}</dd></div>
              <div><dt className="label">Net from picks</dt><dd className="text-3xl font-medium mt-1">{signed(net)}</dd></div>
            </dl>
          </div>
          <div className="mt-12"><NetChart bars={bars} /></div>
        </div>
      </div>

      <div className="wrap py-10">
        <DeadlineBanner deadlines={deadlines} />

        <div className="grid gap-12 lg:grid-cols-[1fr_20rem]">
          <section>
            <h2 className="text-2xl mb-5">Active tournaments</h2>
            {active.length === 0 ? (
              <p className="text-muted">Nothing open or in play right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="table-head py-3 pr-4">Tournament</th>
                      <th className="table-head py-3 pr-4">Your picks</th>
                      <th className="table-head py-3 pr-4 text-right">Net</th>
                      <th className="py-3"><span className="sr-only">Link</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map(t => {
                      const r = t.resultsPublishedAt ? t.eventResults[0] : undefined
                      const open = eventPhase(t) === 'open'
                      return (
                        <tr key={t.id} className="border-b border-line align-top">
                          <td className="py-4 pr-4">
                            <div className="font-semibold">{t.name}</div>
                            <div className="text-muted text-sm">{dateRange(t.startDate, t.endDate)}</div>
                          </td>
                          <td className="py-4 pr-4">
                            {t.picks.length === 0 ? (
                              <span className="text-muted">{open ? 'No picks yet' : 'No picks'}</span>
                            ) : (
                              t.picks.map(p => (
                                <div key={p.id} className={!r || p.pointsEarned > 0 ? '' : 'text-muted'}>
                                  {p.player.name}
                                  {r && <span className="font-semibold"> {p.pointsEarned > 0 ? `+${p.pointsEarned}` : 0}</span>}
                                </div>
                              ))
                            )}
                          </td>
                          <td className={`py-4 pr-4 text-right font-medium ${r ? (r.net >= 0 ? 'text-gain' : 'text-loss') : 'text-muted'}`}>
                            {r ? signed(r.net) : open && t.mainPicksCloseAt ? <span className="text-sm font-normal">closes {formatDateTime(t.mainPicksCloseAt)}</span> : '—'}
                          </td>
                          <td className="py-4 text-right whitespace-nowrap">
                            <Link href={`/picks/${t.id}`} className="link">{open ? 'Make picks' : 'View picks'}</Link>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="text-2xl mb-5">Standings</h2>
            <table className="w-full">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head py-3 w-12">Rank</th>
                  <th className="table-head py-3">Player</th>
                  <th className="table-head py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody>
                {[...top5, ...(showMe && me ? [me] : [])].map(s => (
                  <tr key={s.userId} className={`border-b border-line ${s.userId === userId ? 'bg-you-row' : ''}`}>
                    <td className="py-3 px-1">{rankOf(standings, s.userId)}</td>
                    <td className="py-3">{s.name}</td>
                    <td className="py-3 px-1 text-right font-medium">{s.leaguePoints}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Link href="/leaderboard" className="link inline-block mt-5">Full leaderboard</Link>
            {lastSeason && lastChampion && (
              <p className="text-muted mt-8">
                {lastSeason.year} champion: <span className="text-ink font-medium">{lastChampion.name}</span> ({lastChampion.leaguePoints}).{' '}
                <Link href={`/leaderboard?season=${lastSeason.year}`} className="link">See {lastSeason.year}</Link>
              </p>
            )}
          </section>
        </div>

        {active.map(t => {
          const rows = everyone.get(t.id) ?? []
          const picked = rows.filter(r => r.picks.length).length
          const open = !!t.mainPicksCloseAt && t.mainPicksCloseAt > new Date()
          if (!picked) return null
          return (
            <section key={t.id} className="mt-14">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
                <h2 className="text-2xl">{t.name}: everyone&apos;s picks</h2>
                <Link href={`/picks/${t.id}`} className="link">{eventPhase(t) === 'open' ? 'Make picks' : 'View picks'}</Link>
              </div>
              <p className="label mb-4">
                {picked} of {rows.length} picked.{open && ' Picks can change until the cutoff.'}
              </p>
              <EveryonesPicks rows={rows} userId={userId} scored={!!t.resultsPublishedAt} closed={!open} />
            </section>
          )
        })}
      </div>
    </>
  )
}
