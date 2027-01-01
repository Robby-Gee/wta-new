import { prisma } from '@/lib/prisma'
import { formatDate, formatDateTime } from '@/lib/dates'
import { QUALIFIER_COST } from '@/lib/scoring'
import { RankingsList, type RankedRow } from '@/components/RankingsList'

export const dynamic = 'force-dynamic'

// Cost bands, matching getPlayerCost in lib/scoring.ts
const BANDS = [
  { ranks: '1', cost: 13 }, { ranks: '2', cost: 12 }, { ranks: '3–4', cost: 11 }, { ranks: '5', cost: 10 },
  { ranks: '6', cost: 9 }, { ranks: '7–8', cost: 8 }, { ranks: '9–10', cost: 7 }, { ranks: '11–15', cost: 6 },
  { ranks: '16–20', cost: 5 }, { ranks: '21–25', cost: 4 }, { ranks: '26–32', cost: 3 }, { ranks: '33–75', cost: 2 },
  { ranks: '76+', cost: 1 },
]

export default async function RankingsPage() {
  const editions = await prisma.ranking.groupBy({ by: ['rankingDate'], orderBy: { rankingDate: 'desc' }, take: 2 })
  const [latest, previous] = editions.map(e => e.rankingDate)
  const [players, prior] = await Promise.all([
    prisma.player.findMany({
      where: latest ? { rankings: { some: { rankingDate: latest } } } : {},
      select: { id: true, name: true, country: true, wtaRanking: true, cost: true },
      orderBy: [{ wtaRanking: 'asc' }, { name: 'asc' }],
    }),
    previous ? prisma.ranking.findMany({ where: { rankingDate: previous }, select: { playerId: true, rank: true } }) : Promise.resolve([]),
  ])
  // When the site last imported rankings (the upload, or the automatic job once allowed)
  const lastImport = await prisma.syncRun.findFirst({ where: { job: 'rankings', status: 'ok' }, orderBy: { finishedAt: 'desc' } })
  const priorRank = new Map(prior.map(r => [r.playerId, r.rank]))
  const rows: RankedRow[] = players.map(p => ({
    id: p.id, name: p.name, country: p.country, rank: p.wtaRanking, cost: p.cost,
    change: previous ? (priorRank.has(p.id) ? priorRank.get(p.id)! - p.wtaRanking : null) : undefined,
  }))

  return (
    <>
      <div className="band">
        <div className="wrap flex flex-col gap-6 py-10 md:flex-row md:items-end md:justify-between md:py-14">
          <h1 className="text-3xl sm:text-[2.6rem] leading-tight">Rankings and costs</h1>
          <div className="text-muted md:max-w-xl">
            <p className="text-ink">
              {latest ? <>WTA rankings for <strong className="font-semibold">{formatDate(latest)}</strong>.</> : 'No rankings imported yet.'}
              {lastImport?.finishedAt && <> Last updated {formatDateTime(lastImport.finishedAt)}.</>}
            </p>
            <p>A player&apos;s cost follows her ranking. New rankings usually arrive each Monday.</p>
            <p>Each pick keeps the cost it was made at. A qualifier pick always costs {QUALIFIER_COST}.</p>
          </div>
        </div>
      </div>

      <div className="wrap py-10 grid gap-12 lg:grid-cols-[1fr_16rem]">
        <RankingsList rows={rows} showChange={!!previous} />
        <aside className="lg:order-none order-first">
          <h2 className="text-xl mb-4">What players cost</h2>
          <table className="w-full">
            <thead>
              <tr className="border-b border-line">
                <th className="table-head py-2">Ranking</th>
                <th className="table-head py-2 text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {BANDS.map(b => (
                <tr key={b.ranks} className="border-b border-line">
                  <td className="py-2">{b.ranks}</td>
                  <td className="py-2 text-right font-medium">{b.cost}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted mt-4">Rankings: WTA.</p>
        </aside>
      </div>
    </>
  )
}
