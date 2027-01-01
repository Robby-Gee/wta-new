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

  const [players, myPicks, everyonesPicks, budget] = await Promise.all([
    prisma.player.findMany({ orderBy: [{ wtaRanking: 'asc' }, { name: 'asc' }] }),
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
  const qualifiers = req.qualifier > 0 && !qualLocked ? await qualifierOptions(tournament.wikipediaTitle) : { playerIds: null, note: '' }

  const byMember = new Map<string, { name: string; picks: typeof everyonesPicks }>()
  for (const p of everyonesPicks) {
    const m = byMember.get(p.userId) ?? { name: displayName(p.user), picks: [] }
    m.picks.push(p)
    byMember.set(p.userId, m)
  }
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

        {!canPick && phase !== 'upcoming' && byMember.size === 0 && <p className="text-muted">Picks have closed.</p>}

        {byMember.size > 0 && (
          <section className={canPick ? 'mt-14' : ''}>
            <h2 className="text-xl mb-4">Everyone&apos;s picks</h2>
            <table className="w-full">
              <thead>
                <tr className="border-b border-line">
                  <th className="table-head py-2">Member</th>
                  <th className="table-head py-2">Picks</th>
                </tr>
              </thead>
              <tbody>
                {Array.from(byMember.entries()).map(([id, m]) => (
                  <tr key={id} className={`border-b border-line ${id === userId ? 'bg-you-row' : ''}`}>
                    <td className="py-3 px-2 font-medium align-top">{m.name}</td>
                    <td className="py-3 px-2">
                      {m.picks.map(p => `${p.player.name}${p.pickType === 'QUALIFIER' ? ' (Q)' : ''} · ${p.costPaid}`).join(', ')}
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
