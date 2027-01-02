import type { EveryoneRow } from '@/lib/everyone'

export function EveryonesPicks({ rows, userId, scored, closed }: { rows: EveryoneRow[]; userId: string; scored: boolean; closed: boolean }) {
  return (
    <table className="w-full">
      <thead>
        <tr className="border-b border-line">
          <th className="table-head py-2 w-36 sm:w-56">Member</th>
          <th className="table-head py-2">Picks</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(m => (
          <tr key={m.userId} className={`border-b border-line ${m.userId === userId ? 'bg-you-row' : ''}`}>
            <td className="py-3 px-2 font-medium align-top">{m.name}</td>
            <td className="py-3 px-2">
              {m.picks.length === 0 ? (
                <span className="text-muted">{closed ? 'No picks' : 'Not picked yet'}</span>
              ) : (
                m.picks.map(p => (
                  <span key={p.id} className="block sm:inline sm:mr-5">
                    {p.playerName}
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
  )
}
