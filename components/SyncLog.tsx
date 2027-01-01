import { prisma } from '@/lib/prisma'
import { formatDateTime } from '@/lib/dates'

// Recent automatic-data runs, newest first. Failures are highlighted so they get noticed.
export async function SyncLog() {
  const runs = await prisma.syncRun.findMany({ orderBy: { startedAt: 'desc' }, take: 8 })
  if (runs.length === 0) return null
  return (
    <section className="bg-white p-6 rounded-lg shadow-md mb-8">
      <h2 className="font-semibold mb-3">Automatic updates</h2>
      <ul className="space-y-2 text-sm">
        {runs.map(r => (
          <li key={r.id} className={r.status === 'failed' ? 'text-red-700' : ''}>
            <span className="font-medium capitalize">{r.job}</span> · {formatDateTime(r.startedAt)} ·{' '}
            {r.status === 'failed' ? 'FAILED' : r.status}
            {r.message && <div className="text-gray-600 whitespace-pre-line line-clamp-3">{r.message}</div>}
          </li>
        ))}
      </ul>
    </section>
  )
}
