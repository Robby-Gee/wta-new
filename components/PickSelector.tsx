'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

type Player = { id: string; name: string; country: string | null; wtaRanking: number; cost: number }
type Pick = { id: string; playerId: string; pickType: string; costPaid: number }
type Tab = 'MAIN_DRAW' | 'QUALIFIER'

type Props = {
  tournament: { id: string; name: string; level: string }
  players: Player[]
  existingPicks: Pick[]
  budget: number
  requiredPicks: { mainDraw: number; qualifier: number }
  mainLocked?: boolean
  qualifierLocked?: boolean
  // Admin entry for a member: post here instead, with extra fields, and where to go afterwards
  submitUrl?: string
  extraBody?: Record<string, string>
  afterSaveHref?: string
  ignoreLocks?: boolean
  // Who can be picked (null = anyone): main draw from the actual draw, qualifiers from the qualifier list
  mainPlayerIds?: string[] | null
  qualifierPlayerIds?: string[] | null
  qualifierNote?: string
}

const QUALIFIER_COST = 3
const SHOW = 60 // players listed before searching

export function PickSelector({
  tournament, players, existingPicks, budget, requiredPicks,
  mainLocked = false, qualifierLocked = false,
  submitUrl = '/api/picks', extraBody = {}, afterSaveHref = '/dashboard', ignoreLocks = false,
  mainPlayerIds = null, qualifierPlayerIds = null, qualifierNote = '',
}: Props) {
  const router = useRouter()
  const locked: Record<Tab, boolean> = { MAIN_DRAW: mainLocked && !ignoreLocks, QUALIFIER: qualifierLocked && !ignoreLocks }
  const [main, setMain] = useState(existingPicks.filter(p => p.pickType === 'MAIN_DRAW').map(p => p.playerId))
  const [qual, setQual] = useState(requiredPicks.qualifier > 0 ? existingPicks.filter(p => p.pickType === 'QUALIFIER').map(p => p.playerId) : [])
  const [tab, setTab] = useState<Tab>(locked.MAIN_DRAW && requiredPicks.qualifier > 0 ? 'QUALIFIER' : 'MAIN_DRAW')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players])
  const qualifierAllowed = qualifierPlayerIds ? new Set(qualifierPlayerIds) : null
  const mainAllowed = mainPlayerIds ? new Set(mainPlayerIds) : null
  // A pick already made keeps the cost it was made at
  const costOf = (id: string, type: Tab) =>
    existingPicks.find(p => p.playerId === id && p.pickType === type)?.costPaid ?? (type === 'QUALIFIER' ? QUALIFIER_COST : byId.get(id)?.cost ?? 0)

  const selected = tab === 'MAIN_DRAW' ? main : qual
  const setSelected = tab === 'MAIN_DRAW' ? setMain : setQual
  const limit = tab === 'MAIN_DRAW' ? requiredPicks.mainDraw : requiredPicks.qualifier
  const spend = main.reduce((s, id) => s + costOf(id, 'MAIN_DRAW'), 0) + qual.reduce((s, id) => s + costOf(id, 'QUALIFIER'), 0)
  const available = budget + existingPicks.reduce((s, p) => s + p.costPaid, 0)
  const left = available - spend
  const still = [
    requiredPicks.mainDraw - main.length > 0 ? `${requiredPicks.mainDraw - main.length} main draw` : '',
    requiredPicks.qualifier - qual.length > 0 ? `${requiredPicks.qualifier - qual.length} qualifier` : '',
  ].filter(Boolean)

  const q = search.trim().toLowerCase()
  const pool = players.filter(p =>
    tab === 'QUALIFIER'
      ? !qualifierAllowed || qualifierAllowed.has(p.id) || qual.includes(p.id)
      : !mainAllowed || mainAllowed.has(p.id) || main.includes(p.id)
  )
  const matches = pool.filter(p => !q || p.name.toLowerCase().includes(q) || p.country?.toLowerCase() === q)
  const shown = q ? matches.slice(0, 200) : matches.slice(0, SHOW)

  const toggle = (id: string) => {
    if (locked[tab]) return
    setError('')
    if (selected.includes(id)) setSelected(selected.filter(x => x !== id))
    else if (selected.length < limit) setSelected([...selected, id])
    else if (limit === 1) setSelected([id]) // swap the single pick
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await fetch(submitUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...extraBody, tournamentId: tournament.id, mainDrawPicks: main, qualifierPicks: qual }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save your picks')
      router.push(afterSaveHref)
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your picks')
    } finally {
      setSaving(false)
    }
  }

  const slot = (type: Tab, id: string | undefined, key: string) => {
    const p = id ? byId.get(id) : undefined
    const label = type === 'MAIN_DRAW' ? 'Main draw' : 'Qualifier'
    return (
      <li key={key} className={`rounded-md px-4 py-3 ${p ? 'border border-muted/40' : 'border border-dashed border-muted/50'}`}>
        <div className="text-sm text-muted">{label}</div>
        {p ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{p.name}</span>
            <span className="flex items-center gap-3">
              <span className="font-medium">{costOf(p.id, type)}</span>
              {!locked[type] && (
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => (type === 'MAIN_DRAW' ? setMain(main.filter(x => x !== p.id)) : setQual(qual.filter(x => x !== p.id)))}
                  className="text-xl leading-none px-1"
                >
                  ×
                </button>
              )}
            </span>
          </div>
        ) : (
          <div className="text-muted">{locked[type] ? 'Closed' : 'Empty'}</div>
        )}
      </li>
    )
  }

  const tabs: { id: Tab; label: string; n: number; of: number }[] = [
    { id: 'MAIN_DRAW', label: 'Main draw', n: main.length, of: requiredPicks.mainDraw },
    ...(requiredPicks.qualifier > 0 ? [{ id: 'QUALIFIER' as Tab, label: 'Qualifier', n: qual.length, of: requiredPicks.qualifier }] : []),
  ]

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div role="tablist" aria-label="Pick type" className="inline-flex rounded-md border border-ink overflow-hidden self-start">
            {tabs.map(t => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => { setTab(t.id); setSearch('') }}
                className={`px-5 py-3 font-medium ${tab === t.id ? 'bg-ink text-white' : 'bg-white'}`}
              >
                {t.label} {t.n}/{t.of}
                {locked[t.id] && <span className="sr-only"> (closed)</span>}
              </button>
            ))}
          </div>
          <label className="flex-1">
            <span className="label block mb-1">Search players</span>
            <input className="input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or country code" />
          </label>
        </div>

        <p className="label mt-5 mb-4">
          {locked[tab]
            ? `${tab === 'MAIN_DRAW' ? 'Main-draw' : 'Qualifier'} picks have closed.`
            : tab === 'QUALIFIER'
            ? `${qualifierNote || 'Pick someone coming through qualifying.'} A qualifier pick costs ${QUALIFIER_COST}.`
            : `${mainAllowed ? 'Players in the draw, ordered' : 'Ordered'} by ranking. Higher-ranked players cost more.`}
        </p>

        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map(p => {
            const isPicked = selected.includes(p.id)
            const inOther = (tab === 'MAIN_DRAW' ? qual : main).includes(p.id)
            const cost = tab === 'QUALIFIER' ? QUALIFIER_COST : p.cost
            const tooDear = !isPicked && cost > left + (limit === 1 && selected[0] ? costOf(selected[0], tab) : 0)
            const full = !isPicked && selected.length >= limit && limit !== 1
            const disabled = locked[tab] || inOther || tooDear || full
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => toggle(p.id)}
                  disabled={disabled && !isPicked}
                  aria-pressed={isPicked}
                  className={`w-full rounded-md border px-5 py-4 text-left flex items-center gap-4 ${
                    isPicked ? 'border-ink bg-you-row' : 'border-line bg-white hover:border-muted/60'
                  } disabled:cursor-not-allowed disabled:opacity-45`}
                >
                  <span className="w-8 text-muted">{p.wtaRanking}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-semibold">{p.name}</span>
                    {p.country && <span className="text-muted text-sm"> {p.country}</span>}
                    {inOther && <span className="block text-xs text-muted">Picked as {tab === 'MAIN_DRAW' ? 'qualifier' : 'main draw'}</span>}
                  </span>
                  {isPicked && <span className="text-sm">Picked</span>}
                  <span className="text-lg font-semibold w-6 text-right">{cost}</span>
                </button>
              </li>
            )
          })}
        </ul>
        {!q && matches.length > SHOW && <p className="label mt-4">Showing the top {SHOW}. Search to find anyone else.</p>}
        {!q && matches.length === 0 && <p className="label mt-4">Nobody to pick yet.</p>}
        {q && matches.length === 0 && <p className="label mt-4">No players match “{search}”.</p>}
      </div>

      <aside className="lg:sticky lg:top-6 self-start card p-6">
        <h2 className="text-xl mb-5">Your picks</h2>
        <ul className="space-y-3">
          {Array.from({ length: requiredPicks.mainDraw }, (_, i) => slot('MAIN_DRAW', main[i], `m${i}`))}
          {Array.from({ length: requiredPicks.qualifier }, (_, i) => slot('QUALIFIER', qual[i], `q${i}`))}
        </ul>
        <dl className="mt-6 space-y-2">
          <div className="flex justify-between"><dt>Budget</dt><dd className="font-medium">{available}</dd></div>
          <div className="flex justify-between"><dt>These picks</dt><dd className="font-medium">{spend}</dd></div>
          <div className="flex justify-between items-baseline border-t border-line pt-3">
            <dt className="font-semibold">Left after</dt>
            <dd className={`text-3xl font-semibold ${left < 0 ? 'text-loss' : ''}`}>{left}</dd>
          </div>
        </dl>
        <button onClick={save} disabled={saving || left < 0 || (locked.MAIN_DRAW && locked.QUALIFIER)} className="btn w-full mt-6 py-3.5 text-lg">
          {saving ? 'Saving…' : 'Save picks'}
        </button>
        {error && <p role="alert" className="mt-3 text-sm text-loss">{error}</p>}
        <p className="label mt-3">
          {left < 0 ? `Over budget by ${-left}.` : still.length ? `Still to pick: ${still.join(' and ')}.` : 'All picks made. You can change them until the cutoff.'}
        </p>
      </aside>
    </div>
  )
}
