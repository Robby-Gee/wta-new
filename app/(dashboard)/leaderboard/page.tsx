import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getSeasonStandings, rankOf } from '@/lib/standings'
import { ScoringRules } from '@/components/ScoringRules'
import { SeasonSwitch } from '@/components/SeasonSwitch'

export const dynamic = 'force-dynamic'

export default async function LeaderboardPage({ searchParams }: { searchParams: { season?: string } }) {
  const session = await getServerSession(authOptions)
  const seasons = await prisma.season.findMany({ orderBy: { year: 'desc' } })
  const season = searchParams.season
    ? seasons.find(s => s.year === parseInt(searchParams.season!, 10))
    : seasons.find(s => s.status === 'ACTIVE') ?? seasons[0]
  if (!season) notFound()

  const archived = season.status === 'ARCHIVED'
  const [standings, played] = await Promise.all([
    getSeasonStandings(season.id),
    archived
      ? prisma.tournament.count({ where: { seasonId: season.id } })
      : prisma.tournament.count({ where: { seasonId: season.id, resultsPublishedAt: { not: null } } }),
  ])
  const [first, second] = standings
  const lead = first && second ? first.leaguePoints - second.leaguePoints : 0
  const headline =
    !first || played === 0
      ? `Everyone starts on ${season.startingPoints}`
      : archived
      ? `${first.name} won ${season.year}${lead > 0 ? ` by ${lead}` : ''}`
      : lead > 0
      ? `${first.name} leads by ${lead}`
      : `${standings.filter(s => s.leaguePoints === first.leaguePoints).map(s => s.name).join(' and ')} share the lead`

  // Distance from the starting points: gains go right of the line, losses left
  const dist = standings.map(s => s.leaguePoints - season.startingPoints)
  const maxUp = Math.max(1, ...dist)
  const maxDown = Math.max(0, ...dist.map(d => -d))
  const zero = (maxDown / (maxUp + maxDown)) * 100

  return (
    <>
      <div className="band">
        <div className="wrap flex flex-col gap-6 py-10 md:flex-row md:items-end md:justify-between md:py-14">
          <h1 className="text-3xl sm:text-[2.6rem] leading-tight">{headline}</h1>
          <div className="flex flex-col gap-3 md:items-end">
            <SeasonSwitch seasons={seasons.map(s => s.year)} current={season.year} basePath="/leaderboard" />
            <p className="text-muted">
              {season.year} season, {played === 0 ? 'no results yet' : `after ${played} tournament${played === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>
      </div>

      <div className="wrap py-10">
        <table className="w-full">
          <thead>
            <tr className="border-b border-line">
              <th className="table-head py-3 px-3 w-16">Rank</th>
              <th className="table-head py-3 px-3">Player</th>
              <th className="table-head py-3 px-3 hidden sm:table-cell">Distance from the {season.startingPoints} everyone started on</th>
              <th className="table-head py-3 px-3 text-right">Points</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((s, i) => {
              const isYou = session?.user?.id === s.userId
              const d = dist[i]
              const width = (Math.abs(d) / (maxUp + maxDown)) * 100
              return (
                <tr key={s.userId} className={`border-b border-line ${isYou ? 'bg-you-row' : ''}`}>
                  <td className="py-5 px-3 font-medium">{rankOf(standings, s.userId)}</td>
                  <td className="py-5 px-3">
                    <Link href={`/leaderboard/${s.userId}?season=${season.year}`} className="link">{s.name}</Link>
                    {isYou && <span className="sr-only"> (you)</span>}
                  </td>
                  <td className="py-5 px-3 hidden sm:table-cell w-1/2">
                    <span className="sr-only">{d >= 0 ? '+' : ''}{d} from {season.startingPoints}</span>
                    <div className="relative h-3" aria-hidden="true">
                      <div className="absolute -inset-y-4 border-l border-muted" style={{ left: `${zero}%` }} />
                      {d !== 0 && (
                        <div
                          className={`absolute h-3 ${isYou ? 'bg-you' : d > 0 ? 'bg-bar' : 'bg-loss-bar'} ${d > 0 ? 'rounded-r' : 'rounded-l'}`}
                          style={d > 0 ? { left: `${zero}%`, width: `${width}%` } : { left: `${zero - width}%`, width: `${width}%` }}
                        />
                      )}
                    </div>
                  </td>
                  <td className="py-5 px-3 text-right text-2xl font-medium">{s.leaguePoints}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {standings.length === 0 && <p className="text-muted py-6">No members yet.</p>}
        {archived && <p className="text-muted mt-4">This season is finished and kept exactly as it was scored at the time.</p>}

        <ScoringRules scoringVersion={season.scoringVersion} year={season.year} />
      </div>
    </>
  )
}
