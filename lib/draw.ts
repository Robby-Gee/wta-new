// Parse a Wikipedia singles draw (MediaWiki wikitext) into per-player results for 2027 scoring.
// Untrusted input: size-limited, parsed as text, never rendered.
//
// Rules (see CLAUDE.md): a win is a main-draw match won, walkovers included. A bye is not a match.
// Qualifying draws are ignored. "Q" next to a player marks her as a qualifier (lucky losers, "LL", are not).
// The same match can appear twice (e.g. a section's last round repeated as the finals bracket's first),
// so matches are de-duplicated by round and players.

import { nameKey } from './names'

export const MAX_WIKITEXT_CHARS = 1_000_000

const ROUND_NAMES: Record<string, string> = {
  'first round': 'R1',
  'second round': 'R2',
  'third round': 'R3',
  'fourth round': 'R4',
  quarterfinals: 'QF',
  'quarter-finals': 'QF',
  semifinals: 'SF',
  'semi-finals': 'SF',
  final: 'F',
}
const ROUND_ORDER = ['RR', 'R1', 'R2', 'R3', 'R4', 'QF', 'SF', 'F', 'W']

export type DrawMatch = { round: string; a: string; b: string; winner: string | null } // names as on the page
export type DrawPlayer = {
  name: string
  key: string
  wins: number
  furthest: string // R1..R4, QF, SF, F (runner-up), W (title), RR (WTA Finals group only)
  stillIn: boolean // has an undecided match, or won her last match and the next isn't on the page yet
  qualifier: boolean
}
export type ParsedDraw = { players: DrawPlayer[]; matches: DrawMatch[]; finished: boolean }

export function wikiTitleFromInput(input: string): string {
  const m = input.trim().match(/wikipedia\.org\/wiki\/([^?#]+)/)
  return decodeURIComponent(m ? m[1] : input.trim()).replace(/_/g, ' ')
}

export async function fetchWikitext(title: string): Promise<string> {
  const params = new URLSearchParams({
    action: 'parse', page: title, prop: 'wikitext', format: 'json', formatversion: '2', redirects: '1',
  })
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
    headers: { 'User-Agent': 'wta-fantasy/1.0 (private fantasy league; results import)' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`)
  const data = await res.json()
  if (data.error) throw new Error(`Wikipedia: ${data.error.info}`)
  const text = data.parse?.wikitext
  if (typeof text !== 'string') throw new Error('Wikipedia returned no page text')
  if (text.length > MAX_WIKITEXT_CHARS) throw new Error('Wikipedia page is unexpectedly large')
  return text
}

// Top-level {{Template ...}} blocks whose name matches
function findTemplates(text: string, nameRe: RegExp): string[] {
  const out: string[] = []
  let i = 0
  while ((i = text.indexOf('{{', i)) !== -1) {
    let depth = 0
    let j = i
    for (; j < text.length; j++) {
      if (text.startsWith('{{', j)) { depth++; j++ }
      else if (text.startsWith('}}', j)) { depth--; j++; if (depth === 0) break }
    }
    const inner = text.slice(i + 2, j - 1)
    if (nameRe.test(inner.split(/[|\n]/)[0].trim())) { out.push(inner); i = j + 1 }
    else i += 2
  }
  return out
}

function parseParams(body: string): Record<string, string> {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (let k = 0; k < body.length; k++) {
    const two = body.slice(k, k + 2)
    if (two === '{{' || two === '[[') { depth++; cur += two; k++; continue }
    if (two === '}}' || two === ']]') { depth--; cur += two; k++; continue }
    if (body[k] === '|' && depth === 0) { parts.push(cur); cur = ''; continue }
    cur += body[k]
  }
  parts.push(cur)
  const params: Record<string, string> = {}
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=')
    if (eq !== -1) params[p.slice(0, eq).trim()] = p.slice(eq + 1).trim()
  }
  return params
}

// "[[Zhang Shuai (tennis)|S Zhang]]" -> "Zhang Shuai"
function playerFromCell(cell: string): string | null {
  const m = cell.match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/)
  return m ? m[1].replace(/\s*\([^)]*\)\s*$/, '').trim() : null
}
const isBold = (cell: string) => cell.includes("'''")
const isQualifierSeed = (seed: string | undefined) => !!seed && /(^|[^A-Za-z])Q([^A-Za-z]|$)/.test(seed.replace(/'/g, ''))

export function parseDraw(wikitext: string, opts: { roundRobin?: boolean } = {}): ParsedDraw {
  if (wikitext.length > MAX_WIKITEXT_CHARS) throw new Error('Page too large')
  // Main draw only: stop at a qualifying section on the same page
  const q = wikitext.search(/\n==+\s*Qualif/i)
  const text = q === -1 ? wikitext : wikitext.slice(0, q)

  const names = new Map<string, string>() // key -> display name
  const qualifiers = new Set<string>()
  const matches = new Map<string, DrawMatch>()
  const seen = (name: string) => { const k = nameKey(name); if (!names.has(k)) names.set(k, name); return k }

  for (const body of findTemplates(text, /Bracket/i)) {
    const params = parseParams(body)
    for (const [key, value] of Object.entries(params)) {
      const m = key.match(/^RD(\d+)-team(\d+)$/)
      if (!m) continue
      const slot = parseInt(m[2], 10)
      if (slot % 2 === 0) continue // handle each pair once, from its odd slot
      const round = ROUND_NAMES[(params[`RD${m[1]}`] || '').toLowerCase().trim()]
      if (!round) continue
      const pad = m[2].length
      const other = `RD${m[1]}-team${String(slot + 1).padStart(pad, '0')}`
      const aCell = value
      const bCell = params[other] ?? ''
      const a = playerFromCell(aCell)
      const b = playerFromCell(bCell)
      for (const [cell, name, s] of [[aCell, a, slot], [bCell, b, slot + 1]] as const) {
        if (!name) continue
        const k = seen(name)
        if (isQualifierSeed(params[`RD${m[1]}-seed${String(s).padStart(pad, '0')}`])) qualifiers.add(k)
        void cell
      }
      if (!a || !b) continue // bye or empty slot: not a match
      const winner = isBold(aCell) && !isBold(bCell) ? a : isBold(bCell) && !isBold(aCell) ? b : null
      const id = `${round}|${[nameKey(a), nameKey(b)].sort().join('|')}`
      const existing = matches.get(id)
      if (!existing || (!existing.winner && winner)) matches.set(id, { round, a, b, winner })
    }
  }

  // WTA Finals groups: wins from the W-L column (a withdrawn player and her alternate share a row)
  const rrWins = new Map<string, number>()
  const rrUnfinished = new Set<string>()
  if (opts.roundRobin) {
    for (const body of findTemplates(text, /RR/)) {
      const params = parseParams(body)
      for (const [key, value] of Object.entries(params)) {
        const m = key.match(/^team-(\d+)$/)
        if (!m) continue
        const cells = value.split(/<br\s*\/?>/i)
        const records = (params[`match-w/l-${m[1]}`] || '').split(/<br\s*\/?>/i)
        cells.forEach((cell, idx) => {
          const name = playerFromCell(cell)
          const wl = (records[idx] ?? '').replace(/<[^>]*>|'/g, '').trim().split(/[–-]/)
          const w = parseInt(wl[0], 10)
          const l = parseInt(wl[1], 10)
          if (!name || isNaN(w)) return
          const k = seen(name)
          rrWins.set(k, (rrWins.get(k) ?? 0) + w)
          if (w + (isNaN(l) ? 0 : l) < 3 && !/gray|withdr/i.test(cell)) rrUnfinished.add(k)
        })
      }
    }
  }

  const players: DrawPlayer[] = []
  for (const [k, name] of Array.from(names.entries())) {
    const mine = Array.from(matches.values()).filter(x => nameKey(x.a) === k || nameKey(x.b) === k)
    const wins = mine.filter(x => x.winner && nameKey(x.winner) === k).length + (rrWins.get(k) ?? 0)
    let furthest = opts.roundRobin ? 'RR' : 'R1'
    let stillIn = rrUnfinished.has(k)
    if (mine.length) {
      const last = mine.reduce((p, c) => (ROUND_ORDER.indexOf(c.round) > ROUND_ORDER.indexOf(p.round) ? c : p))
      furthest = last.round
      if (!last.winner) stillIn = true
      else if (nameKey(last.winner) === k) {
        if (last.round === 'F') furthest = 'W'
        else stillIn = true // won, next round not on the page yet
      }
    } else if (!opts.roundRobin) {
      // On the page but no completed pairing (e.g. a seed with a bye whose next match isn't listed yet)
      stillIn = true
    }
    players.push({ name, key: k, wins, furthest, stillIn, qualifier: qualifiers.has(k) })
  }

  const final = Array.from(matches.values()).find(x => x.round === 'F')
  const finished = !!final?.winner
  if (finished) for (const p of players) p.stillIn = false // once the final is decided nobody is still playing
  return { players, matches: Array.from(matches.values()), finished }
}

// Names in the page's "Qualifiers" section (lucky losers are listed separately and excluded).
// Used for the qualifier-pick list once qualifying has finished.
export function parseQualifierList(wikitext: string): string[] {
  const sec = wikitext.slice(0, MAX_WIKITEXT_CHARS).match(/\n(==+)\s*Qualifiers\s*\1\s*\n([\s\S]*?)(?=\n==)/i)
  if (!sec) return []
  return Array.from(sec[2].matchAll(/^[#*].*?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/gm)).map(m => m[1].replace(/\s*\([^)]*\)\s*$/, '').trim())
}
