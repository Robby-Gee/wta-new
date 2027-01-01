import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getSeasonStandings } from '@/lib/standings'
import { ScoringRules } from '@/components/ScoringRules'

export const dynamic = 'force-dynamic'

export default async function LeaderboardPage({ searchParams }: { searchParams: { season?: string } }) {
  const session = await getServerSession(authOptions)
  const seasons = await prisma.season.findMany({ orderBy: { year: 'desc' } })
  const season = searchParams.season
    ? seasons.find(s => s.year === parseInt(searchParams.season!, 10))
    : seasons.find(s => s.status === 'ACTIVE') ?? seasons[0]
  if (!season) notFound()

  const standings = await getSeasonStandings(season.id)
  const archived = season.status === 'ARCHIVED'
  const champion = archived ? standings[0] : null

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-3xl font-bold">Leaderboard</h1>
        <nav aria-label="Season" className="flex gap-2">
          {seasons.map(s => (
            <Link
              key={s.id}
              href={`/leaderboard?season=${s.year}`}
              aria-current={s.id === season.id ? 'page' : undefined}
              className={`px-3 py-1 rounded border text-sm ${s.id === season.id ? 'bg-wta-purple text-white border-wta-purple' : 'bg-white'}`}
            >
              {s.year}
            </Link>
          ))}
        </nav>
      </div>

      {champion && (
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <div className="text-sm text-gray-500">{season.year} champion</div>
          <div className="text-2xl font-bold">🏆 {champion.name}</div>
          <div className="text-gray-600">{champion.leaguePoints} points</div>
        </div>
      )}

      {standings.length === 0 ? (
        <p className="text-gray-500 text-center py-8">No members yet.</p>
      ) : (
        <div className="bg-white rounded-lg shadow-md overflow-hidden">
          <table className="w-full">
            <thead className="bg-wta-purple text-white">
              <tr>
                <th className="px-4 py-3 text-left">Rank</th>
                <th className="px-4 py-3 text-left">Member</th>
                <th className="px-4 py-3 text-right">Points</th>
                <th className="px-4 py-3 text-right hidden sm:table-cell">Events</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s, i) => {
                const isYou = session?.user?.id === s.userId
                const href = `/leaderboard/${s.userId}?season=${season.year}`
                return (
                  <tr key={s.userId} className={`border-b last:border-0 ${isYou ? 'bg-wta-purple/5' : ''}`}>
                    <td className="px-4 py-3 font-bold">#{i + 1}</td>
                    <td className="px-4 py-3">
                      <Link href={href} className="font-medium hover:underline">
                        {s.name}
                      </Link>
                      {isYou && <span className="ml-2 text-xs bg-wta-purple text-white px-2 py-0.5 rounded">You</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-green-600">{s.leaguePoints}</td>
                    <td className="px-4 py-3 text-right text-gray-500 hidden sm:table-cell">{s.eventsPlayed}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-sm text-gray-500 mt-3">
        Points are {season.startingPoints} plus each event&apos;s result (points earned minus points spent).
        {archived && ' This season is finished and read-only.'}
      </p>

      <ScoringRules scoringVersion={season.scoringVersion} />
    </div>
  )
}
