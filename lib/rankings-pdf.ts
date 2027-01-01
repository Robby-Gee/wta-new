// Parse the WTA "Singles Numeric" rankings PDF (wtafiles.wtatennis.com/pdf/rankings/Singles_Numeric.pdf).
// The file is treated as untrusted input: size-limited, read as text only, and validated before anything is saved.
import { prisma } from './prisma'
import { getPlayerCost } from './scoring'
import { nameKey } from './names'

export const MAX_PDF_BYTES = 5 * 1024 * 1024

export type RankedPlayer = { rank: number; name: string; country: string | null; points: number }
export type ParsedRankings = { forDate: string; players: RankedPlayer[] }

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

// "RYBAKINA, ELENA" -> "Elena Rybakina"; keeps hyphens/apostrophes ("KRUGER, ASHLYN" / "O'CONNELL")
function displayName(surnameFirst: string): string {
  const [surname, ...rest] = surnameFirst.split(',')
  const title = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .split(/([\s\-'])/)
      .map(part => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part))
      .join('')
  return `${title(rest.join(','))} ${title(surname)}`.trim()
}

export async function parseRankingsPdf(bytes: Uint8Array): Promise<ParsedRankings> {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new Error('PDF is too large')
  if (Array.from(bytes.slice(0, 5)).map(b => String.fromCharCode(b)).join('') !== '%PDF-') throw new Error('Not a PDF file')

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise
  if (doc.numPages > 80) throw new Error('PDF has too many pages to be the rankings list')

  let forDate: string | null = null
  const players: RankedPlayer[] = []
  // rank, (prior), SURNAME, FIRST, [NAT], points, ...
  const rowRe = /^(\d{1,4})\s+\(([^)]*)\)\s+(.+?,.+?)\s+(?:([A-Z]{3})\s+)?(\d{1,6})(?:\s|$)/

  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const content = await page.getTextContent()
    const rows = new Map<number, { x: number; s: string }[]>()
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue
      const y = Math.round(item.transform[5])
      rows.set(y, [...(rows.get(y) ?? []), { x: item.transform[4], s: item.str.trim() }])
    }
    for (const [, items] of Array.from(rows.entries()).sort((a, b) => b[0] - a[0])) {
      const line = items.sort((a, b) => a.x - b.x).map(i => i.s).join(' ')
      const date = line.match(/^(?:For|As of):\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/)
      if (date && !forDate) {
        const m = MONTHS.indexOf(date[2].toLowerCase())
        if (m >= 0) forDate = `${date[3]}-${String(m + 1).padStart(2, '0')}-${date[1].padStart(2, '0')}`
      }
      const row = line.match(rowRe)
      if (row) {
        players.push({ rank: parseInt(row[1], 10), name: displayName(row[3]), country: row[4] ?? null, points: parseInt(row[5], 10) })
      }
    }
  }

  if (!forDate) throw new Error('Could not find the "For:" date in the PDF')
  return { forDate, players }
}

// Reasons to reject a parsed file (empty = looks fine)
export function validateRankings(parsed: ParsedRankings, previousCount: number): string[] {
  const problems: string[] = []
  const { players } = parsed
  if (players.length < 500) problems.push(`Only ${players.length} players found (expected about 1,500)`)
  if (previousCount > 0 && players.length < previousCount * 0.8) {
    problems.push(`Far fewer players than last time (${players.length} vs ${previousCount})`)
  }
  const count = new Map<number, number>()
  for (const p of players) count.set(p.rank, (count.get(p.rank) ?? 0) + 1)
  for (let r = 1; r <= 100; r++) {
    if (count.has(r)) continue
    // A missing rank is fine if an earlier rank is tied widely enough to cover it (e.g. 2, 2, 4)
    let explained = false
    for (let k = r - 1; k >= 1; k--) {
      if (count.has(k)) { explained = (count.get(k) ?? 0) >= r - k + 1; break }
    }
    if (!explained) problems.push(`Rank ${r} is missing`)
  }
  return problems.slice(0, 10)
}

// Save a rankings edition: Ranking rows for that date, and update current rank/cost if it is the newest edition.
export async function importRankings(parsed: ParsedRankings, opts: { dryRun?: boolean } = {}) {
  const rankingDate = new Date(`${parsed.forDate}T00:00:00Z`)
  const latest = await prisma.ranking.findFirst({ orderBy: { rankingDate: 'desc' } })
  if (latest && latest.rankingDate >= rankingDate) {
    return { skipped: true, reason: `Already have rankings for ${latest.rankingDate.toISOString().slice(0, 10)} or later` }
  }
  const previousCount = latest ? await prisma.ranking.count({ where: { rankingDate: latest.rankingDate } }) : 0
  const problems = validateRankings(parsed, previousCount)
  if (problems.length) return { skipped: true, reason: problems.join('; ') }

  // Match to existing players by normalised name, then by alias
  const [players, aliases] = await Promise.all([
    prisma.player.findMany({ select: { id: true, name: true } }),
    prisma.playerAlias.findMany(),
  ])
  const byKey = new Map<string, string[]>()
  for (const p of players) byKey.set(nameKey(p.name), [...(byKey.get(nameKey(p.name)) ?? []), p.id])
  const aliasMap = new Map(aliases.map(a => [a.alias, a.playerId]))

  const matched: { playerId: string; row: RankedPlayer }[] = []
  const created: RankedPlayer[] = []
  const ambiguous: string[] = []
  for (const row of parsed.players) {
    const key = nameKey(row.name)
    const ids = byKey.get(key) ?? (aliasMap.has(key) ? [aliasMap.get(key)!] : [])
    if (ids.length === 1) matched.push({ playerId: ids[0], row })
    else if (ids.length > 1) ambiguous.push(row.name)
    else created.push(row)
  }

  if (opts.dryRun) return { skipped: false, dryRun: true, forDate: parsed.forDate, matched: matched.length, created: created.length, ambiguous }

  await prisma.$transaction(
    async tx => {
      for (const row of created) {
        const p = await tx.player.create({
          data: { name: row.name, country: row.country, wtaRanking: row.rank, cost: getPlayerCost(row.rank) },
        })
        matched.push({ playerId: p.id, row })
      }
      await tx.ranking.createMany({
        data: matched.map(m => ({ playerId: m.playerId, rankingDate, rank: m.row.rank })),
        skipDuplicates: true,
      })
      // Current rank and cost. Players who dropped off the list keep their last rank.
      for (const m of matched) {
        await tx.player.update({
          where: { id: m.playerId },
          data: { wtaRanking: m.row.rank, cost: getPlayerCost(m.row.rank), ...(m.row.country ? { country: m.row.country } : {}) },
        })
      }
      await tx.syncRun.create({
        data: {
          job: 'rankings', status: 'ok', finishedAt: new Date(), rowsChanged: matched.length,
          message: `Rankings for ${parsed.forDate}: ${matched.length - created.length} updated, ${created.length} new${ambiguous.length ? `, ${ambiguous.length} ambiguous skipped` : ''}`,
        },
      })
    },
    { timeout: 120000, maxWait: 20000 }
  )
  return { skipped: false, forDate: parsed.forDate, updated: matched.length - created.length, created: created.length, ambiguous }
}
