// Run a SQL file against the schema in DIRECT_URL (session pooler).
// Usage: npx tsx scripts/apply-sql.ts prisma/sql/pick-rules.sql
import { PrismaClient } from '@prisma/client'
import fs from 'fs'

const url = process.env.DIRECT_URL!
const schema = new URL(url).searchParams.get('schema') ?? 'public'
const prisma = new PrismaClient({ datasources: { db: { url } } })

// Split on semicolons that end a statement, keeping $$ function bodies intact
function statements(sql: string): string[] {
  const out: string[] = []
  let cur = ''
  let inDollar = false
  for (const line of sql.split('\n')) {
    if (/^\s*--/.test(line) && !inDollar) continue
    cur += line + '\n'
    if ((line.match(/\$\$/g) || []).length % 2 === 1) inDollar = !inDollar
    if (!inDollar && line.trim().endsWith(';')) { out.push(cur.trim()); cur = '' }
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

async function main() {
  const file = process.argv[2]
  console.log(`Applying ${file} to schema "${schema}"`)
  await prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`)
    for (const stmt of statements(fs.readFileSync(file, 'utf8'))) await tx.$executeRawUnsafe(stmt)
  })
  console.log('Done')
}
main().finally(() => prisma.$disconnect())
