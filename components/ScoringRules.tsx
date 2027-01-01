import { LEGACY_ROUND_POINTS_2026, STAGE_BONUS, POINTS_PER_WIN } from '@/lib/scoring'

const LEVELS: { key: keyof typeof STAGE_BONUS; label: string }[] = [
  { key: 'WTA_500', label: 'WTA 500' },
  { key: 'WTA_1000', label: 'WTA 1000' },
  { key: 'GRAND_SLAM', label: 'Grand Slam' },
  { key: 'WTA_FINALS', label: 'WTA Finals' },
]

export function ScoringRules({ scoringVersion }: { scoringVersion: number }) {
  if (scoringVersion === 1) {
    return (
      <section className="mt-8 bg-wta-purple/5 rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">2026 scoring</h2>
        <p className="text-sm text-gray-600 mb-3">Points for the round a player reached.</p>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          {Object.entries(LEGACY_ROUND_POINTS_2026).map(([round, pts]) => (
            <div key={round}>
              <dt className="text-gray-500">{round}</dt>
              <dd className="font-bold">{pts} pts</dd>
            </div>
          ))}
        </dl>
      </section>
    )
  }

  return (
    <section className="mt-8 bg-wta-purple/5 rounded-lg p-6">
      <h2 className="text-lg font-semibold mb-2">Scoring</h2>
      <p className="text-sm text-gray-600 mb-4">
        {POINTS_PER_WIN} points for every main-draw match won (byes don&apos;t count; walkovers do), plus one bonus
        for the furthest she gets.
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-500">
            <th className="py-1 font-normal">Bonus</th>
            {LEVELS.map(l => (
              <th key={l.key} className="py-1 font-normal text-right">{l.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['SF', 'F', 'W'] as const).map(stage => (
            <tr key={stage} className="border-t border-gray-200">
              <td className="py-1">{stage === 'SF' ? 'Semi-final' : stage === 'F' ? 'Runner-up' : 'Title'}</td>
              {LEVELS.map(l => (
                <td key={l.key} className="py-1 text-right font-medium">{STAGE_BONUS[l.key][stage]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
