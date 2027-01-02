import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { REQUIRED_PICKS } from '@/lib/scoring'
import { cutoffPassed, eventPhase } from '@/lib/season'
import { displayName, getUserBudget } from '@/lib/standings'
import { formatDateTime } from '@/lib/dates'
import { LEVEL_LABEL, dateRange } from '@/lib/labels'
import { PickSelector } from '@/components/PickSelector'
import { PageHeader } from '@/components/PageHeader'
import { qualifierOptions } from '@/lib/qualifiers'

export const dynamic = 'force-dynamic'

export default async function PicksPage({ params }: { params: { tournamentId: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect('/login')
  const userId = session.user.id

  const tournament = await prisma.tournament.findUnique({ where: { id: params.tournamentId }, include: { season: true } })
  if (!tournament) notFound()

  const phase = eventPhase(tournament)
  const mainLocked = cutoffPassed(tournament, 'MAIN_DRAW')
  const qualLocked = cutoffPassed(tournament, 'QUALIFIER')
  const req = REQUIRED_PICKS[tournament.level as keyof typeof REQUIRED_PICKS]

  const [players, myPicks, everyonesPicks, members, budget] = await Promise.all([
    prisma.player.findMany({ orderBy: [{ wtaRanking: 'asc' }, { name: 'asc' }] }),
    prisma.pick.findMany({ where: { userId, tournamentId: tournament.id } }),
    // Everyone's picks are visible as soon as they're saved
    prisma.pick.findMany({
      where: { tournamentId: tournament.id, user: { hiddenFromLeaderboard: false } },
      include: { player: true, user: { select: { id: true, name: true } } },
      orderBy: [{ pickType: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.user.findMany({ where: { hiddenFromLeaderboard: false }, select: { id: true, name: true } }),
    tournament.season.status === 'ACTIVE' ? getUserBudget(userId, tournament.seasonId) : Promise.resolve(0),
  ])
  const qualifiers = req.qualifier > 0 && !qualLocked ? await qualifierOptions(tournament.wikipediaTitle) : { playerIds: null, note: '' }

  // Every member, with their picks (members with none are listed too, unless the event is over)
  const byMember = new Map<string, { name: string; picks: typeof everyonesPicks }>()
  for (const m of members) byMember.set(m.id, { name: displayName(m), picks: [] })
  for (const p of everyonesPicks) byMember.get(p.userId)?.picks.push(p)
  const memberRows = Array.from(byMember.entries())
    .filter(([, m]) => m.picks.length || tournament.season.status === 'ACTIVE')
    .sort(([, a], [, b]) => Number(b.picks.length > 0) - Number(a.picks.length > 0) || a.name.localeCompare(b.name))
  const pickedCount = memberRows.filter(([, m]) => m.picks.length).length
  const scored = !!tournament.resultsPublishedAt
  const ask = `Pick ${req.mainDraw} from the main draw${req.qualifier ? ` and ${req.qualifier} qualifier` : ''}.`
  const canPick = phase !== 'upcoming' && tournament.season.status === 'ACTIVE' && !(mainLocked && qualLocked)

  return (
    <>
      <PageHeader title={tournament.name}>
        <p>
          {LEVEL_LABEL[tournament.level]}, {dateRange(tournament.startDate, tournament.endDate)}. {ask}
        </p>
        {phase === 'upcoming' ? (
          <p>Dates are still to be confirmed. Picks open once they are.</p>
        ) : (
          <>
            <p>
              {mainLocked ? 'Main-draw picks have closed.' : `Main draw closes ${formatDateTime(tournament.mainPicksCloseAt!)} UK time.`}{' '}
              {req.qualifier > 0 &&
                (qualLocked
                  ? 'Qualifier picks have closed.'
                  : mainLocked
                  ? `Qualifier closes ${formatDateTime(tournament.qualifierPicksCloseAt!)}.`
                  : 'Qualifier closes 24 hours later.')}
            </p>
            {!mainLocked && <p>Make no picks and you get the lowest score in the league.</p>}
            {pickedCount > 0 && (
              <p>
                <a href="#everyone" className="link">See everyone&apos;s picks</a> ({pickedCount} of {memberRows.length} picked)
              </p>
            )}
          </>
        )}
      </PageHeader>

      <div className="wrap py-10">
        {canPick && (
          <PickSelector
            tournament={tournament}
            players={players}
            existingPicks={myPicks}
            budget={budget}
            requiredPicks={req}
            mainLocked={mainLocked}
            qualifierLocked={qualLocked}
            qualifierPlayerIds={qualifiers.playerIds}
            qualifierNote={qualifiers.note}
          />
        )}

        {!canPick && phase !== 'upcoming' && pickedCount === 0 && <p className="text-muted">Picks have closed.</p>}

        {phase !== 'upcoming' && pickedCount > 0 && (
          <section id="everyone" className={`scroll-mt-6 ${canPick ? 'mt-14' : ''}`}>
            <h2 className="text-xl mb-1">Everyone&apos;s picks</h2>
            <p className="label mb-4">
              {pickedCount} of {memberRows.length} member{memberRows.length === 1 ? ' has' : 's have'} picked.
              {canPick && ' Picks can change until the cutoff.'}
            </p>
            <table className="w-full">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head py-2">Member</th>
                  <th className="table-head py-2">Picks</th>
                </tr>
              </thead>
              <tbody>
                {memberRows.map(([id, m]) => (
                  <tr key={id} className={`border-b border-line ${id === userId ? 'bg-you-row' : ''}`}>
                    <td className="py-3 px-2 font-medium align-top">{m.name}</td>
                    <td className="py-3 px-2">
                      {m.picks.length === 0 ? (
                        <span className="text-muted">{mainLocked ? 'No picks' : 'Not picked yet'}</span>
                      ) : (
                        m.picks.map(p => (
                          <span key={p.id} className="block sm:inline sm:mr-5">
                            {p.player.name}
                            {p.pickType === 'QUALIFIER' && <span className="text-muted"> (Q)</span>}{' '}
                            <span className="text-muted">{p.costPaid}</span>
                            {scored && <> → <span className={p.pointsEarned > 0 ? 'font-semibold' : 'text-muted'}>{p.pointsEarned}</span></>}
                          </span>
                        ))
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </>
  )
}
