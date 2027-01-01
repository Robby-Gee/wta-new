import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getCurrentSeason, eventPhase } from '@/lib/season'
import { getSeasonStandings, getUserBudget } from '@/lib/standings'
import { getUpcomingDeadlines } from '@/lib/deadlines'
import { DeadlineBanner } from '@/components/DeadlineBanner'
import { formatDate, formatDateTime } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')
  const userId = session.user.id

  const season = await getCurrentSeason()
  const [budget, standings, deadlines, tournaments, lastSeason] = await Promise.all([
    getUserBudget(userId, season.id),
    getSeasonStandings(season.id),
    getUpcomingDeadlines(userId),
    prisma.tournament.findMany({
      where: { seasonId: season.id },
      include: { season: true, picks: { where: { userId }, include: { player: true } } },
      orderBy: { startDate: 'asc' },
    }),
    prisma.season.findFirst({ where: { status: 'ARCHIVED' }, orderBy: { year: 'desc' } }),
  ])
  const lastStandings = lastSeason ? await getSeasonStandings(lastSeason.id) : []
  const me = standings.find(s => s.userId === userId)
  const rank = standings.findIndex(s => s.userId === userId) + 1

  const live = tournaments.filter(t => ['open', 'closed'].includes(eventPhase(t)))
  const next = tournaments.filter(t => eventPhase(t) === 'upcoming').slice(0, 3)

  return (
    <div className="max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold mb-6">{season.year} season</h1>

      <DeadlineBanner deadlines={deadlines} />

      <div className="grid sm:grid-cols-3 gap-4 mb-8">
        <div className="bg-white p-6 rounded-lg shadow-md">
          <div className="text-sm text-gray-500 mb-1">Budget</div>
          <div className="text-3xl font-bold text-wta-purple">{budget}</div>
          <div className="text-xs text-gray-500 mt-1">Everyone started on {season.startingPoints}</div>
        </div>
        <div className="bg-white p-6 rounded-lg shadow-md">
          <div className="text-sm text-gray-500 mb-1">League points</div>
          <div className="text-3xl font-bold text-green-600">{me?.leaguePoints ?? season.startingPoints}</div>
          <div className="text-xs text-gray-500 mt-1">{rank ? `Rank ${rank} of ${standings.length}` : 'Not on the leaderboard'}</div>
        </div>
        {lastSeason && lastStandings[0] && (
          <Link href={`/leaderboard?season=${lastSeason.year}`} className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg">
            <div className="text-sm text-gray-500 mb-1">{lastSeason.year} champion</div>
            <div className="text-2xl font-bold">🏆 {lastStandings[0].name}</div>
            <div className="text-xs text-gray-500 mt-1">{lastStandings[0].leaguePoints} points · see {lastSeason.year}</div>
          </Link>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-8">
        <section>
          <h2 className="text-xl font-semibold mb-4">Now</h2>
          {live.length === 0 ? (
            <p className="text-gray-500 bg-white p-4 rounded-lg">Nothing open or in play right now.</p>
          ) : (
            <ul className="space-y-3">
              {live.map(t => (
                <li key={t.id}>
                  <Link href={`/picks/${t.id}`} className="block bg-white p-4 rounded-lg shadow-md hover:shadow-lg">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold">{t.name}</span>
                      <span className="text-sm text-gray-500">{eventPhase(t) === 'open' ? 'Picks open' : 'In play'}</span>
                    </div>
                    <div className="text-sm text-gray-600 mt-1">
                      {t.picks.length ? t.picks.map(p => p.player.name).join(', ') : 'No picks yet'}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="text-xl font-semibold mb-4">Coming up</h2>
          {next.length === 0 ? (
            <p className="text-gray-500 bg-white p-4 rounded-lg">No upcoming tournaments yet.</p>
          ) : (
            <ul className="space-y-3">
              {next.map(t => (
                <li key={t.id} className="bg-white p-4 rounded-lg shadow-md">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{t.name}</span>
                    <span className="text-sm text-green-700">+{t.pointsAllowance}</span>
                  </div>
                  <div className="text-sm text-gray-500 mt-1">
                    {formatDate(t.startDate)}
                    {t.mainPicksCloseAt ? ` · picks close ${formatDateTime(t.mainPicksCloseAt)}` : ' · dates to be confirmed'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
