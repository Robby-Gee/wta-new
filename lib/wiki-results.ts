// Parse WTA draw results from a Wikipedia draw page (e.g. "2026 China Open – Women's singles").
// Winners are marked in bold ('''...''') in the bracket templates; WTA Finals round-robin
// records come from the "4TeamRR" group tables.

const ROUND_NAMES: Record<string, string> = {
  'first round': 'R1',
  'second round': 'R2',
  'third round': 'R3',
  'fourth round': 'R4',
  quarterfinals: 'QF',
  semifinals: 'SF',
  final: 'F',
}

export type WikiPlayerResult = {
  name: string
  // Furthest round reached as stored in Match.round (R1..F, or W for champion). null = still in the draw.
  exitRound: string | null
  // Round-robin wins (WTA Finals only)
  rrWins: number
}

// Accepts a full Wikipedia URL or a page title
export function wikiTitleFromInput(input: string): string {
  const trimmed = input.trim()
  const m = trimmed.match(/wikipedia\.org\/wiki\/([^?#]+)/)
  return decodeURIComponent(m ? m[1] : trimmed).replace(/_/g, ' ')
}

export async function fetchWikitext(title: string): Promise<string> {
  const params = new URLSearchParams({
    action: 'parse',
    page: title,
    prop: 'wikitext',
    format: 'json',
    formatversion: '2',
    redirects: '1',
  })
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
    headers: { 'User-Agent': 'wta-fantasy/1.0 (fantasy league results import)' },
    cache: 'no-store',
  })
  const data = await res.json()
  if (data.error) throw new Error(`Wikipedia: ${data.error.info}`)
  return data.parse.wikitext as string
}

// Find top-level {{Template ...}} blocks whose name matches
function findTemplates(text: string, nameRe: RegExp): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = []
  let i = 0
  while ((i = text.indexOf('{{', i)) !== -1) {
    let depth = 0
    let j = i
    for (; j < text.length; j++) {
      if (text.startsWith('{{', j)) { depth++; j++ }
      else if (text.startsWith('}}', j)) { depth--; j++; if (depth === 0) break }
    }
    const inner = text.slice(i + 2, j - 1)
    const name = inner.split(/[|\n]/)[0].trim()
    if (nameRe.test(name)) {
      out.push({ name, body: inner })
      i = j + 1
    } else {
      i += 2 // descend into nested templates
    }
  }
  return out
}

// Split template params on top-level pipes (ignoring pipes inside {{ }} and [[ ]])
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
    if (eq === -1) continue
    params[p.slice(0, eq).trim()] = p.slice(eq + 1).trim()
  }
  return params
}

// "[[Zhang Shuai (tennis)|S Zhang]]" -> "Zhang Shuai"
function playerFromCell(cell: string): string | null {
  const m = cell.match(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/)
  if (!m) return null
  return m[1].replace(/\s*\([^)]*\)\s*$/, '').trim()
}

const isBold = (cell: string) => cell.includes("'''")

// Order-insensitive, accent-insensitive key, so "Zheng Qinwen" matches "Qinwen Zheng"
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .toLowerCase()
    .replace(/[^a-z\s-]/g, '')
    .split(/[\s-]+/)
    .filter(Boolean)
    .sort()
    .join(' ')
}

type Appearance = { roundIdx: number; round: string; won: boolean | null }

export function parseDraw(wikitext: string): WikiPlayerResult[] {
  // Only look at the main draw (stop at a qualifying section if one is on the same page)
  const qIdx = wikitext.search(/\n==\s*Qualifying/i)
  const text = qIdx === -1 ? wikitext : wikitext.slice(0, qIdx)

  const appearances = new Map<string, { name: string; list: Appearance[] }>()
  const roundOrder = ['R1', 'R2', 'R3', 'R4', 'QF', 'SF', 'F']

  for (const t of findTemplates(text, /Bracket/i)) {
    const params = parseParams(t.body)
    for (const [key, value] of Object.entries(params)) {
      const m = key.match(/^RD(\d+)-team(\d+)$/)
      if (!m) continue
      const roundLabel = ROUND_NAMES[(params[`RD${m[1]}`] || '').toLowerCase().trim()]
      if (!roundLabel) continue
      const name = playerFromCell(value)
      if (!name) continue

      // Opponent is the other slot in the pair (1&2, 3&4, ...)
      const slot = parseInt(m[2], 10)
      const oppSlot = slot % 2 === 1 ? slot + 1 : slot - 1
      const pad = m[2].length
      const oppValue = params[`RD${m[1]}-team${String(oppSlot).padStart(pad, '0')}`] ?? ''
      const won = isBold(value) ? true : isBold(oppValue) ? false : null

      const k = nameKey(name)
      if (!appearances.has(k)) appearances.set(k, { name, list: [] })
      appearances.get(k)!.list.push({ roundIdx: roundOrder.indexOf(roundLabel), round: roundLabel, won })
    }
  }

  // Round-robin wins (WTA Finals)
  const rrWins = new Map<string, number>()
  for (const t of findTemplates(text, /RR/)) {
    const params = parseParams(t.body)
    for (const [key, value] of Object.entries(params)) {
      const m = key.match(/^team-(\d+)$/)
      if (!m) continue
      // A withdrawn player and her alternate share one row, separated by <br/>
      const names = value.split(/<br\s*\/?>/i).map(playerFromCell)
      const records = (params[`match-w/l-${m[1]}`] || '').split(/<br\s*\/?>/i)
      names.forEach((name, idx) => {
        const wl = (records[idx] ?? '').replace(/<[^>]*>|'/g, '').trim()
        const wins = parseInt(wl.split(/[–-]/)[0], 10)
        if (!name || isNaN(wins)) return
        const k = nameKey(name)
        rrWins.set(k, (rrWins.get(k) ?? 0) + wins)
        if (!appearances.has(k)) appearances.set(k, { name, list: [] })
      })
    }
  }

  const results: WikiPlayerResult[] = []
  for (const [k, { name, list }] of Array.from(appearances.entries())) {
    let exitRound: string | null = null
    if (list.length > 0) {
      const last = list.reduce((a, b) => (b.roundIdx > a.roundIdx ? b : a))
      if (last.won === false) exitRound = last.round
      else if (last.won === true && last.round === 'F') exitRound = 'W'
      // otherwise still playing (won, waiting for next round, or match not played yet)
    } else if (rrWins.has(k)) {
      exitRound = 'RR' // went out in the round robin
    }
    results.push({ name, exitRound, rrWins: rrWins.get(k) ?? 0 })
  }
  return results
}

// Turn a player's result into Match rows ({ round, won: true }), using this app's conventions:
// one row for the round she went out in (W for champion); WTA Finals also gets one RR row per group win.
export function resultToRows(r: WikiPlayerResult, level: string): string[] {
  const rows: string[] = []
  if (level === 'WTA_FINALS') {
    for (let i = 0; i < r.rrWins; i++) rows.push('RR')
    if (r.exitRound && r.exitRound !== 'RR') rows.push(r.exitRound)
  } else if (r.exitRound) {
    rows.push(r.exitRound)
  }
  return rows
}
