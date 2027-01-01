'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

type Tournament = {
  id: string
  name: string
  level: string
  startDate: string
  endDate: string
  venueTimezone: string | null
  mainPicksCloseAt: string | null
  qualifierPicksCloseAt: string | null
  resultsPublishedAt: string | null
  drawSize: number | null
  wikipediaTitle: string | null
}

const LEVELS = [
  { value: 'WTA_500', label: 'WTA 500' },
  { value: 'WTA_1000', label: 'WTA 1000' },
  { value: 'GRAND_SLAM', label: 'Grand Slam' },
  { value: 'WTA_FINALS', label: 'WTA Finals' },
]

// Common WTA venue timezones (any IANA name is accepted)
const TIMEZONES = [
  'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Melbourne', 'Asia/Qatar', 'Asia/Dubai',
  'America/Los_Angeles', 'America/New_York', 'America/Toronto', 'America/Mexico_City', 'Europe/Madrid',
  'Europe/Rome', 'Europe/Paris', 'Europe/Berlin', 'Europe/London', 'Asia/Shanghai', 'Asia/Tokyo',
  'Asia/Seoul', 'Asia/Singapore', 'Asia/Riyadh',
]

const uk = (d: string | null, withTime = false) =>
  d
    ? new Date(d).toLocaleString('en-GB', {
        timeZone: 'Europe/London',
        weekday: withTime ? 'short' : undefined,
        day: 'numeric',
        month: 'short',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }),
      })
    : '—'

const emptyForm = { name: '', level: 'WTA_500', startDate: '', endDate: '', venueTimezone: '', drawSize: '', wikipediaTitle: '' }

export default function AdminTournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const res = await fetch('/api/admin/tournaments')
    setTournaments(res.ok ? await res.json() : [])
    setLoading(false)
  }
  useEffect(() => {
    load()
  }, [])

  const startEdit = (t: Tournament) => {
    setEditingId(t.id)
    setShowForm(true)
    setForm({
      name: t.name,
      level: t.level,
      startDate: t.startDate.slice(0, 10),
      endDate: t.endDate.slice(0, 10),
      venueTimezone: t.venueTimezone ?? '',
      drawSize: t.drawSize?.toString() ?? '',
      wikipediaTitle: t.wikipediaTitle ?? '',
    })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage('')
    const res = await fetch(editingId ? `/api/admin/tournaments/${editingId}` : '/api/admin/tournaments', {
      method: editingId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const data = await res.json()
    if (res.ok) {
      setMessage(data.notes?.length ? data.notes.join(' ') : editingId ? 'Saved.' : 'Tournament added.')
      setForm(emptyForm)
      setEditingId(null)
      setShowForm(false)
      load()
    } else {
      setMessage(data.error || 'Something went wrong')
    }
    setSaving(false)
  }

  const remove = async (t: Tournament) => {
    if (!confirm(`Delete ${t.name}?`)) return
    const res = await fetch(`/api/admin/tournaments/${t.id}`, { method: 'DELETE' })
    const data = await res.json()
    setMessage(res.ok ? `${t.name} deleted.` : data.error)
    load()
  }

  if (loading) return <div className="p-8">Loading...</div>

  return (
    <div className="max-w-5xl mx-auto py-8 px-4">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Tournaments</h1>
        <div className="flex gap-2">
        <button
          onClick={async () => {
            setSaving(true)
            setMessage('Checking Wikipedia for tournament changes…')
            const res = await fetch('/api/admin/tournaments/sync', { method: 'POST' })
            const data = await res.json()
            setMessage(data.status === 'failed' ? `Update failed: ${data.message}. Nothing was changed.` : data.message)
            setSaving(false)
            load()
          }}
          disabled={saving}
          className="border border-wta-purple text-wta-purple px-4 py-2 rounded-lg disabled:opacity-50"
        >
          Update tournaments
        </button>
        <button
          onClick={() => {
            setShowForm(!showForm)
            setEditingId(null)
            setForm(emptyForm)
          }}
          className="bg-wta-purple text-white px-4 py-2 rounded-lg"
        >
          {showForm ? 'Cancel' : 'Add tournament'}
        </button>
        </div>
      </div>

      {message && <p role="status" className="mb-4 text-sm bg-white border rounded-lg p-3 whitespace-pre-line">{message}</p>}

      {showForm && (
        <form onSubmit={submit} className="bg-white p-6 rounded-lg shadow-md mb-8 grid md:grid-cols-2 gap-4">
          <label className="block text-sm">
            <span className="font-medium">Name</span>
            <input className="mt-1 w-full px-3 py-2 border rounded-lg" required value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Level</span>
            <select className="mt-1 w-full px-3 py-2 border rounded-lg" value={form.level} disabled={!!editingId}
              onChange={e => setForm({ ...form, level: e.target.value })}>
              {LEVELS.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium">Main draw starts</span>
            <input type="date" className="mt-1 w-full px-3 py-2 border rounded-lg" required value={form.startDate}
              onChange={e => setForm({ ...form, startDate: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Ends</span>
            <input type="date" className="mt-1 w-full px-3 py-2 border rounded-lg" required value={form.endDate}
              onChange={e => setForm({ ...form, endDate: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Venue timezone</span>
            <input list="tz-list" className="mt-1 w-full px-3 py-2 border rounded-lg" placeholder="e.g. Australia/Brisbane"
              value={form.venueTimezone} onChange={e => setForm({ ...form, venueTimezone: e.target.value })} />
            <datalist id="tz-list">{TIMEZONES.map(tz => <option key={tz} value={tz} />)}</datalist>
            <span className="text-gray-500 text-xs">Picks only open once this is set. Cutoffs are worked out from it.</span>
          </label>
          <label className="block text-sm">
            <span className="font-medium">Draw size</span>
            <input type="number" min={4} className="mt-1 w-full px-3 py-2 border rounded-lg" value={form.drawSize}
              onChange={e => setForm({ ...form, drawSize: e.target.value })} />
          </label>
          <label className="block text-sm md:col-span-2">
            <span className="font-medium">Wikipedia draw article</span>
            <input className="mt-1 w-full px-3 py-2 border rounded-lg" placeholder="2027 Brisbane International – Women's singles"
              value={form.wikipediaTitle} onChange={e => setForm({ ...form, wikipediaTitle: e.target.value })} />
          </label>
          <div className="md:col-span-2">
            <button type="submit" disabled={saving} className="bg-wta-purple text-white px-6 py-2 rounded-lg disabled:opacity-50">
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add tournament'}
            </button>
          </div>
        </form>
      )}

      {tournaments.length === 0 ? (
        <p className="text-gray-500">No tournaments this season yet.</p>
      ) : (
        <ul className="space-y-3">
          {tournaments.map(t => (
            <li key={t.id} className="bg-white p-4 rounded-lg shadow-md">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <div className="font-semibold">{t.name}</div>
                  <div className="text-sm text-gray-500">
                    {LEVELS.find(l => l.value === t.level)?.label} · {uk(t.startDate)} to {uk(t.endDate)}
                    {t.venueTimezone ? ` · ${t.venueTimezone}` : ''}
                  </div>
                  <div className="text-sm mt-1">
                    {t.mainPicksCloseAt ? (
                      <>Main draw closes <strong>{uk(t.mainPicksCloseAt, true)}</strong>
                        {t.level !== 'WTA_FINALS' && <> · qualifier <strong>{uk(t.qualifierPicksCloseAt, true)}</strong></>} (UK time)</>
                    ) : (
                      <span className="text-amber-700">No cutoff yet: set the venue timezone to open picks</span>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-3 text-sm">
                  <Link href={`/admin/picks/${t.id}`} className="text-wta-purple hover:underline">Enter picks</Link>
                  <button onClick={() => startEdit(t)} className="text-blue-600 hover:underline">Edit</button>
                  <button onClick={() => remove(t)} className="text-red-600 hover:underline">Delete</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
