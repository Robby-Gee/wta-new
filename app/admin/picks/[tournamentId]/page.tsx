import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { REQUIRED_PICKS } from '@/lib/scoring'
import { cutoffPassed } from '@/lib/season'
import { displayName, getUserBudget } from '@/lib/standings'
import { formatDateTime } from '@/lib/dates'
import { PickSelector } from '@/components/PickSelector'

export const dynamic = 'force-dynamic'

// Admin: enter or correct a member's picks, including after the cutoff. Every save is logged.
export default async function AdminEnterPicksPage({
  params,
  searchParams,
}: {
  params: { tournamentId: string }
  searchParams: { member?: string }
}) {
  const tournament = await prisma.tournament.findUnique({ where: { id: params.tournamentId }, include: { season: true } })
  if (!tournament) notFound()

  const [members, audits] = await Promise.all([
    prisma.user.findMany({
      where: { hiddenFromLeaderboard: false },
      include: { picks: { where: { tournamentId: tournament.id }, include: { player: true } } },
      orderBy: { name: 'asc' },
    }),
    prisma.pickAudit.findMany({
      where: { tournamentId: tournament.id },
      include: { user: { select: { name: true } }, actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ])
  const member = members.find(m => m.id === searchParams.member)
  const required = REQUIRED_PICKS[tournament.level as keyof typeof REQUIRED_PICKS]
  const mainLocked = cutoffPassed(tournament, 'MAIN_DRAW')
  const qualLocked = cutoffPassed(tournament, 'QUALIFIER')

  const [players, budget] = member
    ? await Promise.all([
        prisma.player.findMany({ orderBy: { wtaRanking: 'asc' } }),
        getUserBudget(member.id, tournament.seasonId),
      ])
    : [[], 0]

  return (
    <div className="max-w-6xl mx-auto py-8 px-4">
      <Link href="/admin/tournaments" className="text-wta-purple hover:underline">← Tournaments</Link>
      <h1 className="text-3xl font-bold mt-4">Enter picks · {tournament.name}</h1>
      <p className="text-gray-600 mt-1 mb-6">
        {mainLocked || qualLocked
          ? 'Picks have closed for members. You can still enter them here; each save is logged.'
          : 'Picks are still open to members.'}
        {mainLocked && ' New main-draw picks cost what the player was worth in the last rankings before the cutoff.'}
      </p>

      {tournament.season.status !== 'ACTIVE' ? (
        <p className="bg-white p-6 rounded-lg shadow-md">This season is archived and read-only.</p>
      ) : (
        <>
          <ul className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 mb-8">
            {members.map(m => (
              <li key={m.id}>
                <Link
                  href={`/admin/picks/${tournament.id}?member=${m.id}`}
                  aria-current={m.id === member?.id ? 'true' : undefined}
                  className={`block p-3 rounded-lg border bg-white ${m.id === member?.id ? 'border-wta-purple ring-2 ring-wta-purple' : ''}`}
                >
                  <div className="font-medium">{displayName(m)}</div>
                  <div className="text-sm text-gray-500">
                    {m.picks.length ? m.picks.map(p => `${p.player.name} (${p.costPaid})`).join(', ') : 'No picks'}
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {member && (
            <>
              <h2 className="text-xl font-semibold mb-4">{displayName(member)}&apos;s picks</h2>
              <PickSelector
                key={member.id}
                tournament={tournament}
                players={players}
                existingPicks={member.picks}
                budget={budget}
                requiredPicks={required}
                submitUrl="/api/admin/picks"
                extraBody={{ userId: member.id }}
                afterSaveHref={`/admin/picks/${tournament.id}`}
                ignoreLocks
              />
            </>
          )}
        </>
      )}

      {audits.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold mb-3">Admin entry log</h2>
          <ul className="text-sm space-y-1">
            {audits.map(a => (
              <li key={a.id}>
                {formatDateTime(a.createdAt)}: picks for {a.user.name} entered by {a.actor.name ?? 'admin'}
                {(a.detail as { afterCutoff?: boolean }).afterCutoff ? ' (after the cutoff)' : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
