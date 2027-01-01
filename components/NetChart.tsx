'use client'

import { useState } from 'react'

export type NetBar = { id: string; name: string; level: string; month: string; spent: number; earned: number; net: number; missed: boolean }

// "Your season, over and under the net": one bar per published event, gains above the line, losses below.
// Polarity is carried by position (above/below), colour is secondary; every bar is a button with its values.
export function NetChart({ bars }: { bars: NetBar[] }) {
  const best = bars.reduce<NetBar | null>((b, x) => (!b || x.net > b.net ? x : b), null)
  const [selected, setSelected] = useState<string | null>(best?.id ?? null)
  if (bars.length === 0) {
    return <p className="text-muted">Your season chart fills in as each tournament&apos;s results are published.</p>
  }
  const max = Math.max(4, ...bars.map(b => Math.abs(b.net)))
  const up = Math.max(0, ...bars.map(b => b.net)) / max
  const down = Math.max(0, ...bars.map(b => -b.net)) / max
  const H = 200 // px for the tallest bar
  const sel = bars.find(b => b.id === selected) ?? bars[bars.length - 1]
  const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

  return (
    <figure>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <figcaption className="font-semibold">Your season, over and under the net</figcaption>
        <p aria-live="polite" className="text-muted">
          <span className="font-semibold text-ink">{sel.name}</span> {sel.level},{' '}
          {sel.missed ? 'no picks (lowest result applied)' : `spent ${sel.spent}, earned ${sel.earned}`}{' '}
          <span className={`font-semibold ${sel.net >= 0 ? 'text-gain' : 'text-loss'}`}>{signed(sel.net)}</span>
        </p>
      </div>
      <div className="relative" style={{ height: (up + down) * H + 2 }} aria-hidden="false">
        <div className="absolute inset-x-0 border-t-2 border-ink" style={{ top: up * H }} />
        <div className="absolute inset-0 flex gap-[2px]">
          {bars.map(b => {
            const h = Math.max(3, (Math.abs(b.net) / max) * H)
            const isSel = b.id === sel.id
            const colour = isSel ? 'bg-you' : b.net >= 0 ? 'bg-bar' : 'bg-loss-soft'
            return (
              <button
                key={b.id}
                type="button"
                onMouseEnter={() => setSelected(b.id)}
                onFocus={() => setSelected(b.id)}
                onClick={() => setSelected(b.id)}
                aria-label={`${b.name}: ${signed(b.net)}`}
                aria-pressed={isSel}
                className="relative flex-1 min-w-[6px] max-w-[48px] h-full"
              >
                <span
                  className={`absolute inset-x-[15%] ${colour} ${b.net >= 0 ? 'rounded-t' : 'rounded-b'}`}
                  style={b.net >= 0 ? { bottom: down * H + 1, height: b.net === 0 ? 3 : h } : { top: up * H + 1, height: h }}
                />
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex gap-[2px] mt-3 text-sm text-muted" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.id} className="flex-1 min-w-[6px] max-w-[48px] overflow-visible whitespace-nowrap">
            {i === 0 || bars[i - 1].month !== b.month ? b.month : ''}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Result per tournament</caption>
        <thead><tr><th>Tournament</th><th>Spent</th><th>Earned</th><th>Result</th></tr></thead>
        <tbody>
          {bars.map(b => (
            <tr key={b.id}><td>{b.name}</td><td>{b.spent}</td><td>{b.earned}</td><td>{signed(b.net)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
