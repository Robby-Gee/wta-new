import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { cutoffPassed } from '@/lib/season'
import { displayName, getSeasonStandings } from '@/lib/standings'
import { formatDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: { userId: string }
  searchParams: { season?: string }
}) {
  const session = await getServerSession(authOptions)
  const season = searchParams.season
    ? await prisma.season.findUnique({ where: { year: parseInt(searchParams.season, 10) } })
    : await prisma.season.findFirst({ where: { status: 'ACTIVE' }, orderBy: { year: 'desc' } })
  if (!season) notFound()

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, name: true, hiddenFromLeaderboard: true },
  })
  if (!user || user.hiddenFromLeaderboard) notFound()

  const isOwn = session?.user?.id === user.id
  const [standings, tournaments] = await Promise.all([
    getSeasonStandings(season.id),
    prisma.tournament.findMany({
      where: { seasonId: season.id },
      include: {
        season: true,
        picks: { where: { userId: user.id }, include: { player: true } },
        eventResults: { where: { userId: user.id } },
      },
      orderBy: { startDate: 'desc' },
    }),
  ])
  const rank = standings.findIndex(s => s.userId === user.id) + 1
  const me = standings.find(s => s.userId === user.id)

  // Other members' picks stay hidden until that pick type's cutoff has passed
  const rows = tournaments
    .map(t => {
      const visiblePicks = t.picks.filter(p => isOwn || cutoffPassed(t, p.pickType))
      const hiddenCount = t.picks.length - visiblePicks.length
      const result = t.resultsPublishedAt || season.status === 'ARCHIVED' ? t.eventResults[0] : undefined
      return { t, visiblePicks, hiddenCount, result }
    })
    .filter(r => r.visiblePicks.length > 0 || r.hiddenCount > 0 || r.result)

  return (
    <div className="max-w-4xl mx-auto">
      <Link href={`/leaderboard?season=${season.year}`} className="inline-block text-wta-purple hover:underline mb-6">
        ← {season.year} leaderboard
      </Link>

      <div className="bg-white rounded-lg shadow-md p-6 mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{displayName(user)}</h1>
          <p className="text-gray-500 mt-1">
            {season.year}: rank {rank} of {standings.length}
          </p>
        </div>
        <div className="text-right">
          <div className="text-4xl font-bold text-green-600">{me?.leaguePoints ?? season.startingPoints}</div>
          <div className="text-gray-500 text-sm">points</div>
        </div>
      </div>

      <section className="bg-white rounded-lg shadow-md overflow-hidden">
        <h2 className="text-lg font-semibold p-6 pb-4">Tournaments</h2>
        {rows.length === 0 ? (
          <p className="text-gray-500 px-6 pb-6">Nothing yet this season.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Tournament</th>
                  <th className="px-4 py-3 text-left font-medium">Picks (cost)</th>
                  <th className="px-4 py-3 text-right font-medium">Spent</th>
                  <th className="px-4 py-3 text-right font-medium">Earned</th>
                  <th className="px-4 py-3 text-right font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ t, visiblePicks, hiddenCount, result }) => (
                  <tr key={t.id} className="border-t align-top">
                    <td className="px-4 py-3">
                      <div className="font-medium">{t.name}</div>
                      <div className="text-gray-500">{formatDate(t.startDate)}</div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      {visiblePicks.map(p => (
                        <div key={p.id}>
                          {p.player.name} <span className="text-gray-400">({p.costPaid})</span>
                          {p.pickType === 'QUALIFIER' && <span className="text-gray-400"> · Q</span>}
                        </div>
                      ))}
                      {hiddenCount > 0 && (
                        <div className="text-gray-400 italic">
                          {hiddenCount} pick{hiddenCount > 1 ? 's' : ''} hidden until the cutoff
                        </div>
                      )}
                      {result?.missed && <div className="text-gray-500 italic">No picks: lowest result applied</div>}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-500">{result ? result.spent : ''}</td>
                    <td className="px-4 py-3 text-right text-green-700">{result ? result.earned : ''}</td>
                    <td className="px-4 py-3 text-right font-bold">
                      {result ? (
                        <span className={result.net >= 0 ? 'text-green-700' : 'text-orange-700'}>
                          {result.net > 0 ? '+' : ''}
                          {result.net}
                        </span>
                      ) : (
                        <span className="text-gray-400 font-normal">pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
