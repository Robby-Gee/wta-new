// Tournament calendar from Wikipedia: the "YYYY WTA Tour" schedule for which events exist, then each
// event's own article for exact dates. If the source looks wrong, nothing is saved and the failure is logged.
import { prisma } from './prisma'
import { computeCutoffs } from './cutoffs'
import { TOURNAMENT_ALLOWANCE } from './scoring'
import { MAX_WIKITEXT_CHARS } from './draw'

const UA = 'wta-fantasy/1.0 (private fantasy league; calendar)'

const LEVELS: Record<string, keyof typeof TOURNAMENT_ALLOWANCE> = {
  'wta 500': 'WTA_500',
  'wta 1000': 'WTA_1000',
  'grand slam': 'GRAND_SLAM',
  'wta finals': 'WTA_FINALS',
}

// Venue city -> IANA timezone. Unknown cities leave the timezone empty for the admin to set.
const CITY_TZ: Record<string, string> = {
  brisbane: 'Australia/Brisbane', adelaide: 'Australia/Adelaide', melbourne: 'Australia/Melbourne', sydney: 'Australia/Sydney',
  'abu dhabi': 'Asia/Dubai', dubai: 'Asia/Dubai', doha: 'Asia/Qatar', riyadh: 'Asia/Riyadh',
  'indian wells': 'America/Los_Angeles', 'san diego': 'America/Los_Angeles', miami: 'America/New_York', charleston: 'America/New_York',
  washington: 'America/New_York', 'washington, d.c.': 'America/New_York', cincinnati: 'America/New_York', mason: 'America/New_York',
  'new york': 'America/New_York', 'new york city': 'America/New_York', montreal: 'America/Toronto', toronto: 'America/Toronto',
  monterrey: 'America/Monterrey', guadalajara: 'America/Mexico_City', 'mérida': 'America/Merida',
  stuttgart: 'Europe/Berlin', berlin: 'Europe/Berlin', 'bad homburg': 'Europe/Berlin', madrid: 'Europe/Madrid', rome: 'Europe/Rome',
  paris: 'Europe/Paris', strasbourg: 'Europe/Paris', london: 'Europe/London', eastbourne: 'Europe/London', linz: 'Europe/Vienna',
  'ostrava': 'Europe/Prague', beijing: 'Asia/Shanghai', wuhan: 'Asia/Shanghai', ningbo: 'Asia/Shanghai', tokyo: 'Asia/Tokyo',
  seoul: 'Asia/Seoul', singapore: 'Asia/Singapore', wimbledon: 'Europe/London', 'flushing meadows': 'America/New_York',
}
export function timezoneForCity(city: string | null): string | null {
  return city ? CITY_TZ[city.toLowerCase().trim()] ?? null : null
}

export type CalendarEvent = {
  article: string // "2027 Brisbane International"
  name: string // "Brisbane International"
  city: string | null
  level: keyof typeof TOURNAMENT_ALLOWANCE
  drawSize: number | null
  week: string | null // Monday of the calendar week, YYYY-MM-DD (tentative until the event page gives dates)
  weeks: number
}

async function apiGet(params: Record<string, string>) {
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`, {
    headers: { 'User-Agent': UA },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`)
  return res.json()
}

// Parse the schedule tables. Each event cell looks like:
//   [[2027 Brisbane International|Brisbane International]]<ref ...>...</ref><br/>
//   [[Brisbane]], Australia<br/>
//   WTA 500<br/>
//   Hard – $1,206,446 – 48S/16D
export function parseTourCalendar(wikitext: string, year: number): CalendarEvent[] {
  if (wikitext.length > MAX_WIKITEXT_CHARS) throw new Error('Calendar page is unexpectedly large')
  const start = wikitext.search(/\n==\s*Schedule\s*==/)
  const end = wikitext.search(/\n==\s*(Points distribution|Statistical information|Retirements|See also)/)
  if (start === -1) throw new Error('No Schedule section on the calendar page')
  const schedule = wikitext.slice(start, end === -1 ? undefined : end).replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '')

  const events: CalendarEvent[] = []
  // An event cell: style="background:..." |[[Link|Name]] ... up to the next table cell.
  // The year's article comes from {{dlt|2027 ...}} (the link itself is often to the event in general).
  const cellRe = /style="background:#[0-9A-Fa-f]{6};"\s*\|\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\]([\s\S]*?)(?=\n\||\n!|$)/g
  // Week labels ("| rowspan="4" |Jan 11", with a second line "Jan 25" for two-week events) precede their events
  const weekRe = /\n\|\s*(?:rowspan="\d+"\s*)?\|\s*([A-Z][a-z]{2}) (\d{1,2})\s*\n(?:([A-Z][a-z]{2}) (\d{1,2})\s*\n)?/g
  const weeks = Array.from(schedule.matchAll(weekRe)).map(w => ({ at: w.index ?? 0, start: monDay(year, w[1], w[2]), two: !!w[3] }))
  for (const m of Array.from(schedule.matchAll(cellRe))) {
    const wk = weeks.filter(w => w.at < (m.index ?? 0)).pop()
    const rest = m[3]
    const dlt = rest.match(new RegExp(`\\{\\{dlt\\|(${year} [^|}]+)`))?.[1]
    const article = (dlt ?? (m[1].startsWith(`${year} `) ? m[1] : '')).trim()
    if (!article) continue
    const lines = rest.split(/<br\s*\/?>|\n/).map(l => l.trim()).filter(Boolean)
    const plain = (l: string) => l.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').toLowerCase()
    const levelLine = lines.find(l => LEVELS[plain(l)])
    if (!levelLine) continue
    const cityLine = lines.find(l => /^\[\[[^\]]+\]\],/.test(l))
    const city = cityLine?.match(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/)?.[1] ?? null
    const draw = lines.map(l => l.match(/(\d+)S\b/)).find(Boolean)
    events.push({ article, name: (m[2] ?? m[1]).trim(), city, level: LEVELS[plain(levelLine)], drawSize: draw ? parseInt(draw[1], 10) : null, week: wk?.start ?? null, weeks: wk?.two ? 2 : 1 })
  }
  // De-duplicate (an event can be linked twice in a table)
  return Array.from(new Map(events.map(e => [e.article, e])).values())
}

function monDay(year: number, mon: string, day: string): string | null {
  const m = MONTHS.findIndex(x => x.startsWith(mon.toLowerCase()))
  return m >= 0 ? iso(year, m, parseInt(day, 10)) : null
}
const addDays = (isoDate: string, n: number) => new Date(Date.parse(isoDate) + n * 86400e3).toISOString().slice(0, 10)

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

// Infobox "| date = 3–10 January 2027", "17 – 31 January 2027", "27 April – 10 May 2027"
export function parseEventDates(wikitext: string): { start: string; end: string } | null {
  const line = wikitext.match(/^\s*\|\s*dates?\s*=\s*(.+)$/im)?.[1]
  if (!line) return null
  const text = line.replace(/<[^>]+>|\{\{[^}]*\}\}|\[\[|\]\]/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
  const mo = (s: string) => MONTHS.indexOf(s.toLowerCase())
  let m = text.match(/^(\d{1,2})\s*[–-]\s*(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/)
  if (m && mo(m[3]) >= 0) return { start: iso(+m[4], mo(m[3]), +m[1]), end: iso(+m[4], mo(m[3]), +m[2]) }
  m = text.match(/^(\d{1,2})\s+([A-Za-z]+)\s*[–-]\s*(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/)
  if (m && mo(m[2]) >= 0 && mo(m[4]) >= 0) return { start: iso(+m[5], mo(m[2]), +m[1]), end: iso(+m[5], mo(m[4]), +m[3]) }
  return null
}

// Whether the event also has an ATP draw (decides "– Women's singles" vs "– Singles")
const hasAtp = (wikitext: string) => /\|\s*category\s*=.*ATP/i.test(wikitext)

// Apply a (new) start date and timezone to a tournament's cutoffs, never reopening a cutoff that has passed
export function nextCutoffs(
  current: { mainPicksCloseAt: Date | null; qualifierPicksCloseAt: Date | null },
  startDate: string,
  tz: string | null,
  now = new Date()
): { mainPicksCloseAt?: Date; qualifierPicksCloseAt?: Date; notes: string[] } {
  if (!tz) return { notes: [] }
  const next = computeCutoffs(startDate, tz)
  const out: { mainPicksCloseAt?: Date; qualifierPicksCloseAt?: Date; notes: string[] } = { notes: [] }
  if (current.mainPicksCloseAt && current.mainPicksCloseAt <= now) {
    if (+current.mainPicksCloseAt !== +next.mainPicksCloseAt) out.notes.push('main-draw cutoff had passed, kept')
  } else out.mainPicksCloseAt = next.mainPicksCloseAt
  if (current.qualifierPicksCloseAt && current.qualifierPicksCloseAt <= now) {
    if (+current.qualifierPicksCloseAt !== +next.qualifierPicksCloseAt) out.notes.push('qualifier cutoff had passed, kept')
  } else out.qualifierPicksCloseAt = next.qualifierPicksCloseAt
  return out
}

export async function syncTournaments(year: number, opts: { dryRun?: boolean } = {}) {
  const run = opts.dryRun ? null : await prisma.syncRun.create({ data: { job: 'tournaments', status: 'running' } })
  const finish = async (status: string, message: string, rowsChanged = 0) => {
    if (run) await prisma.syncRun.update({ where: { id: run.id }, data: { status, message, rowsChanged, finishedAt: new Date() } })
    return { status, message, rowsChanged }
  }
  try {
    const season = await prisma.season.findUnique({ where: { year } })
    if (!season || season.status !== 'ACTIVE') return finish('skipped', `No active ${year} season`)

    const tour = await apiGet({ action: 'parse', page: `${year} WTA Tour`, prop: 'wikitext', redirects: '1' })
    if (tour.error) throw new Error(`Calendar page: ${tour.error.info}`)
    const events = parseTourCalendar(tour.parse.wikitext, year)
    // Sanity check: a full season has ~35 of these events; early on the page may only run a few months
    if (events.length < 5) throw new Error(`Only ${events.length} events found on the calendar page; it may have changed shape`)

    // Exact dates: all event articles in batches of 50
    const pages = new Map<string, string>()
    for (let i = 0; i < events.length; i += 50) {
      const batch = events.slice(i, i + 50).map(e => e.article)
      const q = await apiGet({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|'), redirects: '1' })
      const redirects = new Map<string, string>((q.query?.redirects ?? []).map((r: { from: string; to: string }) => [r.to, r.from]))
      for (const p of q.query?.pages ?? []) {
        const content = p.revisions?.[0]?.slots?.main?.content
        if (content && content.length <= MAX_WIKITEXT_CHARS) pages.set(redirects.get(p.title) ?? p.title, content)
      }
    }

    const existing = await prisma.tournament.findMany({ where: { seasonId: season.id } })
    const changes: string[] = []
    const writes: (() => Promise<unknown>)[] = []
    for (const e of events) {
      const page = pages.get(e.article)
      const dates = page ? parseEventDates(page) : null
      const tz = timezoneForCity(e.city)
      // Slams and combined ATP/WTA events have a men's draw too, so the women's page is "– Women's singles"
      const singles = `${e.article} – ${e.level === 'GRAND_SLAM' || (page && hasAtp(page)) ? "Women's singles" : 'Singles'}`
      const t = existing.find(x => x.eventArticle === e.article)
      if (!t) {
        // No event page yet: add it from the calendar week with dates to be confirmed (no cutoffs, picks not open)
        if (!dates && !e.week) { changes.push(`${e.name}: no dates yet, skipped`); continue }
        const when = dates ?? { start: e.week!, end: addDays(e.week!, e.weeks * 7 - 1) }
        const cut = dates && tz ? computeCutoffs(dates.start, tz) : null
        changes.push(`Added ${e.name} (${dates ? dates.start : `week of ${e.week}, dates to be confirmed`}${dates && !tz ? ', timezone needed' : ''})`)
        writes.push(() => prisma.tournament.create({
          data: {
            seasonId: season.id, name: e.name, level: e.level, eventArticle: e.article, city: e.city,
            startDate: new Date(when.start), endDate: new Date(when.end),
            pointsAllowance: TOURNAMENT_ALLOWANCE[e.level], venueTimezone: tz, drawSize: e.drawSize,
            wikipediaTitle: singles, datesConfirmed: !!cut,
            mainPicksCloseAt: cut?.mainPicksCloseAt ?? null, qualifierPicksCloseAt: cut?.qualifierPicksCloseAt ?? null,
          },
        }))
        continue
      }
      if (!dates) continue
      const data: Record<string, unknown> = {}
      if (!t.drawSize && e.drawSize) data.drawSize = e.drawSize
      if (!t.wikipediaTitle) data.wikipediaTitle = singles
      if (!t.city && e.city) data.city = e.city
      const zone = t.venueTimezone ?? tz
      if (!t.venueTimezone && tz) data.venueTimezone = tz
      const startChanged = t.startDate.toISOString().slice(0, 10) !== dates.start
      if (startChanged || !t.datesConfirmed || (!t.mainPicksCloseAt && zone)) {
        const nc = nextCutoffs(t, dates.start, zone)
        if (!t.datesConfirmed) changes.push(`${t.name}: dates confirmed (${dates.start})`)
        if (startChanged) {
          data.startDate = new Date(dates.start)
          if (t.datesConfirmed) changes.push(`${t.name}: start date ${t.startDate.toISOString().slice(0, 10)} → ${dates.start}${nc.notes.length ? ` (${nc.notes.join('; ')})` : ''}`)
        }
        if (nc.mainPicksCloseAt) data.mainPicksCloseAt = nc.mainPicksCloseAt
        if (nc.qualifierPicksCloseAt) data.qualifierPicksCloseAt = nc.qualifierPicksCloseAt
        if (zone) data.datesConfirmed = true
      }
      if (t.endDate.toISOString().slice(0, 10) !== dates.end) data.endDate = new Date(dates.end)
      if (Object.keys(data).length) writes.push(() => prisma.tournament.update({ where: { id: t.id }, data }))
    }

    if (opts.dryRun) return { status: 'dry-run', message: changes.join('\n') || 'No changes', rowsChanged: writes.length, events }
    for (const w of writes) await w()
    return finish('ok', changes.length ? changes.join('\n') : `Checked ${events.length} events: no changes`, writes.length)
  } catch (error) {
    return finish('failed', error instanceof Error ? error.message : String(error))
  }
}
