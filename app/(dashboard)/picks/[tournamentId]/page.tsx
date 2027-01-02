import { getServerSession } from 'next-auth'
import { redirect, notFound } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { REQUIRED_PICKS } from '@/lib/scoring'
import { cutoffPassed, eventPhase } from '@/lib/season'
import { getUserBudget } from '@/lib/standings'
import { getEveryonesPicks } from '@/lib/everyone'
import { EveryonesPicks } from '@/components/EveryonesPicks'
import { formatDateTime } from '@/lib/dates'
import { LEVEL_LABEL, dateRange } from '@/lib/labels'
import { PickSelector } from '@/components/PickSelector'
import { PageHeader } from '@/components/PageHeader'
import { drawOptions } from '@/lib/qualifiers'
import { drawPageExists } from '@/lib/wiki-page'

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

  const [players, myPicks, everyone, budget] = await Promise.all([
    prisma.player.findMany({ orderBy: [{ wtaRanking: 'asc' }, { name: 'asc' }] }),
    prisma.pick.findMany({ where: { userId, tournamentId: tournament.id } }),
    getEveryonesPicks([tournament.id], tournament.season.status === 'ACTIVE'),
    tournament.season.status === 'ACTIVE' ? getUserBudget(userId, tournament.seasonId) : Promise.resolve(0),
  ])
  const hasDrawPage = phase === 'open' ? await drawPageExists(tournament.wikipediaTitle) : true
  const options = hasDrawPage && !(mainLocked && qualLocked) ? await drawOptions(tournament.wikipediaTitle) : null

  const memberRows = everyone.get(tournament.id) ?? []
  const pickedCount = memberRows.filter(m => m.picks.length).length
  const scored = !!tournament.resultsPublishedAt
  const ask = `Pick ${req.mainDraw} from the main draw${req.qualifier ? ` and ${req.qualifier} qualifier` : ''}.`
  const canPick = phase !== 'upcoming' && hasDrawPage && tournament.season.status === 'ACTIVE' && !(mainLocked && qualLocked)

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
            mainPlayerIds={options?.main ?? null}
            qualifierPlayerIds={req.qualifier > 0 ? options?.qualifier ?? null : null}
            qualifierNote={options?.qualifierNote ?? ''}
          />
        )}

        {!hasDrawPage && (
          <div className="card p-5 mb-10">
            <h2 className="text-lg font-semibold">Draw currently not available</h2>
            <p className="text-muted mt-1">The final tournament draws are confirmed 3 days before play starts. Check back then to see who&apos;s playing.</p>
          </div>
        )}
        {!canPick && hasDrawPage && phase !== 'upcoming' && pickedCount === 0 && <p className="text-muted">Picks have closed.</p>}

        {phase !== 'upcoming' && pickedCount > 0 && (
          <section id="everyone" className={`scroll-mt-6 ${canPick ? 'mt-14' : ''}`}>
            <h2 className="text-xl mb-1">Everyone&apos;s picks</h2>
            <p className="label mb-4">
              {pickedCount} of {memberRows.length} member{memberRows.length === 1 ? ' has' : 's have'} picked.
              {canPick && ' Picks can change until the cutoff.'}
            </p>
            <EveryonesPicks rows={memberRows} userId={userId} scored={scored} closed={mainLocked} />
          </section>
        )}
      </div>
    </>
  )
}
