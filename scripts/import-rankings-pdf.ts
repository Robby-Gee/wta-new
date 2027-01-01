// Import a WTA rankings PDF into the database in DATABASE_URL.
// Usage: npx tsx scripts/import-rankings-pdf.ts <file.pdf> [--commit]
import fs from 'fs'
import { parseRankingsPdf, importRankings, validateRankings } from '../lib/rankings-pdf'
import { prisma } from '../lib/prisma'

async function main() {
  const [file, flag] = process.argv.slice(2)
  const parsed = await parseRankingsPdf(new Uint8Array(fs.readFileSync(file)))
  console.log(`Rankings for ${parsed.forDate}: ${parsed.players.length} players`)
  console.log('Top 5:', parsed.players.slice(0, 5).map(p => `${p.rank} ${p.name} (${p.country})`).join(', '))
  console.log('Checks:', validateRankings(parsed, 0).join('; ') || 'all passed')
  const result = await importRankings(parsed, { dryRun: flag !== '--commit' })
  console.log(JSON.stringify(result, (k, v) => (k === 'ambiguous' && v.length > 10 ? [...v.slice(0, 10), `...${v.length - 10} more`] : v)))
}
main().finally(() => prisma.$disconnect())
