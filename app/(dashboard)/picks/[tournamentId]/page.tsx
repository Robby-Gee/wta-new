import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { REQUIRED_PICKS } from '@/lib/scoring'
import { cutoffPassed, eventPhase } from '@/lib/season'
import { displayName, getUserBudget } from '@/lib/standings'
import { formatDate, formatDateTime, timeUntil } from '@/lib/dates'
import { PickSelector } from '@/components/PickSelector'
import { qualifierOptions } from '@/lib/qualifiers'

export const dynamic = 'force-dynamic'

export default async function PicksPage({ params }: { params: { tournamentId: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')
  const userId = session.user.id

  const tournament = await prisma.tournament.findUnique({
    where: { id: params.tournamentId },
    include: { season: true },
  })
  if (!tournament) notFound()

  const phase = eventPhase(tournament)
  const mainLocked = cutoffPassed(tournament, 'MAIN_DRAW')
  const qualLocked = cutoffPassed(tournament, 'QUALIFIER')
  const requiredPicks = REQUIRED_PICKS[tournament.level as keyof typeof REQUIRED_PICKS]

  const [players, myPicks, everyonesPicks, budget] = await Promise.all([
    prisma.player.findMany({ orderBy: { wtaRanking: 'asc' } }),
    prisma.pick.findMany({ where: { userId, tournamentId: tournament.id } }),
    // Other members' picks: only the types whose cutoff has passed
    prisma.pick.findMany({
      where: {
        tournamentId: tournament.id,
        pickType: { in: [...(mainLocked ? ['MAIN_DRAW' as const] : []), ...(qualLocked ? ['QUALIFIER' as const] : [])] },
        user: { hiddenFromLeaderboard: false },
      },
      include: { player: true, user: { select: { id: true, name: true } } },
    }),
    tournament.season.status === 'ACTIVE' ? getUserBudget(userId, tournament.seasonId) : Promise.resolve(0),
  ])
  const qualifiers = requiredPicks.qualifier > 0 && !qualLocked ? await qualifierOptions(tournament.wikipediaTitle) : { playerIds: null, note: '' }

  const byMember = new Map<string, { name: string; picks: typeof everyonesPicks }>()
  for (const p of everyonesPicks) {
    const m = byMember.get(p.userId) ?? { name: displayName(p.user), picks: [] }
    m.picks.push(p)
    byMember.set(p.userId, m)
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">{tournament.name}</h1>
        <p className="text-gray-500 mt-1">
          {tournament.level.replace('_', ' ')} · starts {formatDate(tournament.startDate)} · +{tournament.pointsAllowance} budget
        </p>
      </div>

      {phase === 'upcoming' ? (
        <p className="bg-white p-6 rounded-lg shadow-md">Picks open once this tournament&apos;s dates are confirmed.</p>
      ) : (
        <>
          <div className="bg-white p-4 rounded-lg shadow-md mb-6 grid sm:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-gray-500">Your budget</div>
              <div className="text-2xl font-bold text-wta-purple">{budget}</div>
            </div>
            <div>
              <div className="text-gray-500">Main draw ({requiredPicks.mainDraw})</div>
              <div className="font-medium">
                {mainLocked ? 'Closed' : `Closes ${formatDateTime(tournament.mainPicksCloseAt!)} (${timeUntil(tournament.mainPicksCloseAt!)})`}
              </div>
            </div>
            {requiredPicks.qualifier > 0 && (
              <div>
                <div className="text-gray-500">Qualifier ({requiredPicks.qualifier})</div>
                <div className="font-medium">
                  {qualLocked ? 'Closed' : `Closes ${formatDateTime(tournament.qualifierPicksCloseAt!)} (${timeUntil(tournament.qualifierPicksCloseAt!)})`}
                </div>
              </div>
            )}
          </div>

          <PickSelector
            tournament={tournament}
            players={players}
            existingPicks={myPicks}
            budget={budget}
            requiredPicks={requiredPicks}
            mainLocked={mainLocked}
            qualifierLocked={qualLocked}
            qualifierPlayerIds={qualifiers.playerIds}
            qualifierNote={qualifiers.note}
          />
        </>
      )}

      {byMember.size > 0 && (
        <section className="mt-8 bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-semibold mb-3">Everyone&apos;s picks</h2>
          <ul className="space-y-2 text-sm">
            {Array.from(byMember.entries()).map(([id, m]) => (
              <li key={id} className="flex flex-wrap gap-2">
                <span className="font-medium w-28">{m.name}</span>
                <span className="text-gray-700">
                  {m.picks.map(p => `${p.player.name}${p.pickType === 'QUALIFIER' ? ' (Q)' : ''}`).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
