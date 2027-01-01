import { LEGACY_ROUND_POINTS_2026, STAGE_BONUS, POINTS_PER_WIN } from '@/lib/scoring'

const COLS = [
  { key: 'WTA_500', label: 'WTA 500' },
  { key: 'WTA_1000', label: 'WTA 1000' },
  { key: 'GRAND_SLAM', label: 'Slam' },
] as const

export function ScoringRules({ scoringVersion, year }: { scoringVersion: number; year: number }) {
  if (scoringVersion === 1) {
    return (
      <section className="mt-16">
        <h2 className="text-2xl mb-2">Scoring in {year}</h2>
        <p className="text-muted mb-6 max-w-2xl">Points for the furthest round a player reached. The WTA Finals gave 3 for each group win.</p>
        <table className="w-full max-w-xl">
          <tbody>
            {Object.entries(LEGACY_ROUND_POINTS_2026).map(([round, pts]) => (
              <tr key={round} className="border-b border-line">
                <td className="py-3 px-3 font-medium">{round === 'W' ? 'Title' : round === 'F' ? 'Runner-up' : round}</td>
                <td className="py-3 px-3 text-right">{pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    )
  }

  const row = (label: string, value: (k: (typeof COLS)[number]['key']) => number) => (
    <tr className="border-b border-line">
      <th scope="row" className="py-4 px-3 text-left font-semibold">{label}</th>
      {COLS.map(c => <td key={c.key} className="py-4 px-3 text-right">+{value(c.key)}</td>)}
    </tr>
  )
  return (
    <section className="mt-16">
      <h2 className="text-2xl mb-2">Scoring for {year}</h2>
      <p className="text-muted mb-6 max-w-2xl">
        She gets only the highest bonus she reaches. First-round byes and qualifying wins score nothing; walkovers count as
        wins. The WTA Finals use the Slam bonuses, and each group win counts.
      </p>
      <table className="w-full">
        <thead>
          <tr className="border-b border-line">
            <td />
            {COLS.map(c => <th key={c.key} scope="col" className="table-head py-3 px-3 text-right">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {row('Each main-draw win', () => POINTS_PER_WIN)}
          {row('Reaches the semi-final', k => STAGE_BONUS[k].SF)}
          {row('Reaches the final', k => STAGE_BONUS[k].F)}
          {row('Wins the title', k => STAGE_BONUS[k].W)}
        </tbody>
      </table>
    </section>
  )
}
