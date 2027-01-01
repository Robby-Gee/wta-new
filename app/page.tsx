import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { STAGE_BONUS, POINTS_PER_WIN, TOURNAMENT_ALLOWANCE, REQUIRED_PICKS } from '@/lib/scoring'

const COLS = [
  { key: 'WTA_500', label: 'WTA 500' },
  { key: 'WTA_1000', label: 'WTA 1000' },
  { key: 'GRAND_SLAM', label: 'Slam' },
] as const

const EVENTS = [
  { key: 'GRAND_SLAM', label: 'Grand Slam' },
  { key: 'WTA_1000', label: 'WTA 1000' },
  { key: 'WTA_500', label: 'WTA 500' },
  { key: 'WTA_FINALS', label: 'WTA Finals' },
] as const

export default async function Home() {
  // Members go straight to their dashboard
  if ((await getServerSession(authOptions))?.user) redirect('/dashboard')

  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap py-16 md:py-24">
          <h1 className="text-4xl sm:text-6xl leading-[1.05] max-w-3xl">Every pick costs points. Every win earns them back.</h1>
          <p className="mt-6 text-lg text-white/80 max-w-xl">
            Draft WTA players on a budget for every 500, 1000 and Grand Slam. The deeper they go, the more you score.
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link href="/register" className="inline-flex items-center rounded-md bg-mint px-6 py-3 font-semibold text-ink hover:bg-mint/90">
              Get started
            </Link>
            <Link href="/login" className="inline-flex items-center rounded-md border border-white/40 px-6 py-3 font-medium hover:border-white">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <div className="wrap py-14 space-y-16">
        <section className="grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl mb-3">A Slam slip</h2>
            <p className="text-muted">Two main-draw picks and a qualifier, paid for from your budget.</p>
          </div>
          <table className="w-full">
            <thead>
              <tr className="border-b border-line">
                <th className="table-head py-3 pr-4">Player</th>
                <th className="table-head py-3 pr-4 text-right">Cost</th>
                <th className="table-head py-3 text-right">Earned</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Top seed', 'Wins the title', 13, 33],
                ['Top-ten player', 'Wins 3 matches', 7, 9],
                ['A qualifier', 'Wins 2 matches', 3, 6],
              ].map(([who, what, cost, earned]) => (
                <tr key={who} className="border-b border-line">
                  <td className="py-3 pr-4"><span className="font-semibold">{who}</span> <span className="text-muted">{what}</span></td>
                  <td className="py-3 pr-4 text-right">{cost}</td>
                  <td className="py-3 text-right font-medium">{earned}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="text-2xl mb-3">What a win is worth</h2>
          <p className="text-muted max-w-2xl mb-6">
            Three points for every match she wins, plus a bonus for going deep that grows with the event. She gets only the
            highest bonus she reaches. First-round byes and qualifying wins score nothing. The WTA Finals use the Slam bonuses.
          </p>
          <table className="w-full">
            <thead>
              <tr className="border-b border-line"><td />{COLS.map(c => <th key={c.key} className="table-head py-3 px-3 text-right">{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {[
                ['Each main-draw win', () => POINTS_PER_WIN],
                ['Reaches the semi-final', (k: (typeof COLS)[number]['key']) => STAGE_BONUS[k].SF],
                ['Reaches the final', (k: (typeof COLS)[number]['key']) => STAGE_BONUS[k].F],
                ['Wins the title', (k: (typeof COLS)[number]['key']) => STAGE_BONUS[k].W],
              ].map(([label, fn]) => (
                <tr key={label as string} className="border-b border-line">
                  <th scope="row" className="py-4 px-3 text-left font-semibold">{label as string}</th>
                  {COLS.map(c => <td key={c.key} className="py-4 px-3 text-right">+{(fn as (k: (typeof COLS)[number]['key']) => number)(c.key)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2 className="text-2xl mb-3">Start on 50. Make it last the season.</h2>
          <p className="text-muted max-w-2xl mb-6">
            Everyone gets the same opening budget. Higher-ranked players cost more, and a bonus lands in your budget when each
            tournament begins.
          </p>
          <table className="w-full">
            <thead>
              <tr className="border-b border-line">
                <th className="table-head py-3 pr-4">Tournament</th>
                <th className="table-head py-3 pr-4">You pick</th>
                <th className="table-head py-3 text-right">Budget bonus</th>
              </tr>
            </thead>
            <tbody>
              {EVENTS.map(e => {
                const r = REQUIRED_PICKS[e.key]
                return (
                  <tr key={e.key} className="border-b border-line">
                    <td className="py-3 pr-4 font-semibold">{e.label}</td>
                    <td className="py-3 pr-4">{r.mainDraw} main draw{r.qualifier ? `, ${r.qualifier} qualifier` : ''}</td>
                    <td className="py-3 text-right">+{TOURNAMENT_ALLOWANCE[e.key]}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>

        <section className="text-center py-6">
          <h2 className="text-3xl mb-6">Prove you know WTA tennis best.</h2>
          <Link href="/register" className="btn px-8 py-3 text-lg">Get started</Link>
        </section>
      </div>
    </>
  )
}
