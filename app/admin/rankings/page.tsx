import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { RankingsUpload } from '@/components/RankingsUpload'
import { SyncLog } from '@/components/SyncLog'
import { formatDate } from '@/lib/dates'

export const dynamic = 'force-dynamic'

export default async function AdminRankingsPage() {
  const latest = await prisma.ranking.findFirst({ orderBy: { rankingDate: 'desc' } })
  const top = await prisma.player.findMany({ orderBy: { wtaRanking: 'asc' }, take: 10 })
  return (
    <div className="wrap py-10 space-y-10">
      <p className="text-muted">
        Current rankings: {latest ? <span className="text-ink font-medium">{formatDate(latest.rankingDate)}</span> : 'none imported yet'}.
        Costs follow the ranking; each pick keeps the cost it was made at.
      </p>
      <RankingsUpload />
      <section>
        <h2 className="text-xl mb-3">Top 10 now</h2>
        <ol className="grid sm:grid-cols-2 gap-x-10">
          {top.map(p => (
            <li key={p.id} className="flex justify-between border-b border-line py-2">
              <span><span className="text-muted w-8 inline-block">{p.wtaRanking}</span>{p.name}</span>
              <span className="font-medium">{p.cost}</span>
            </li>
          ))}
        </ol>
        <Link href="/admin/players" className="link inline-block mt-4">All players</Link>
      </section>
      <SyncLog />
    </div>
  )
}
