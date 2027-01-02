import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getCurrentSeason, eventPhase } from '@/lib/season'
import { displayName, getSeasonStandings, rankOf } from '@/lib/standings'
import { getUpcomingDeadlines } from '@/lib/deadlines'
import { PicksDue } from '@/components/PicksDue'
import { drawPageExists } from '@/lib/wiki-page'
import { PopularPicks } from '@/components/PopularPicks'
import { NetChart, type NetBar } from '@/components/NetChart'
import { LEVEL_LABEL, signed } from '@/lib/labels'
import { getEveryonesPicks } from '@/lib/everyone'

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
    getUpcomingDeadlines(userId, new Date(), 2),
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
  // Only nag about tournaments members can actually pick for (their draw page is up)
  const pickable = new Map(await Promise.all(
    Array.from(new Set(deadlines.map(d => d.tournamentId))).map(async id => {
      const t = tournaments.find(x => x.id === id)
      return [id, await drawPageExists(t?.wikipediaTitle ?? null)] as const
    })
  ))
  const dueNow = deadlines.filter(d => pickable.get(d.tournamentId))
  const best = bars.length ? bars.reduce((b, x) => (x.net > b.net ? x : b)) : null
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
          {bars.length > 0 && <div className="mt-12"><NetChart bars={bars} /></div>}
        </div>
      </div>

      <div className="wrap py-10">
        <PicksDue deadlines={dueNow} />

        <div className="grid gap-12 lg:grid-cols-[1fr_20rem]">
          <div>
            {active.map(t => (
              <PopularPicks
                key={t.id}
                tournament={t}
                rows={everyone.get(t.id) ?? []}
                userId={userId}
                scored={!!t.resultsPublishedAt}
                closed={!!t.mainPicksCloseAt && t.mainPicksCloseAt <= new Date()}
              />
            ))}
            {active.every(t => !(everyone.get(t.id) ?? []).some(r => r.picks.length)) && (
              <p className="text-muted">No picks in yet for the current tournaments. <Link href="/tournaments" className="link">See tournaments</Link></p>
            )}
          </div>

          <div className="space-y-12">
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

          {me && (
            <section className="card p-6">
              <h2 className="text-xl mb-4">Your season</h2>
              <dl className="space-y-2">
                <div className="flex justify-between"><dt className="text-muted">Position</dt><dd className="font-medium">{ordinal(rank)} of {standings.length}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Tournaments scored</dt><dd className="font-medium">{bars.length}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-muted">Best result</dt><dd className="font-medium text-right">{best ? `${signed(best.net)} at ${best.name}` : '—'}</dd></div>
              </dl>
              <Link href={`/leaderboard/${userId}`} className="link inline-block mt-5">Your stats</Link>
            </section>
          )}
          </div>
        </div>

      </div>
    </>
  )
}
