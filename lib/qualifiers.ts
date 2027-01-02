import { prisma } from './prisma'
import { nameKey } from './names'
import { parseDraw, parseQualifierList, MAX_WIKITEXT_CHARS } from './draw'

// Who can be picked for a tournament, from its Wikipedia draw (cached for 30 minutes).
// Main draw: players in the draw. If the draw can't be read, anyone (null).
// Qualifier:
// - Once qualifiers are named (Qualifiers list, or "Q" in the draw): just them.
// - Before that: everyone except players already in the main draw.
// - No draw yet: anyone ranked outside the top 40 (players ranked higher go straight into the main draw).
export const QUALIFIER_MIN_RANK = 41
const MIN_DRAW_PLAYERS = 8 // fewer than this and we treat the draw as not readable

export type DrawOptions = {
  main: string[] | null
  qualifier: string[] | null
  qualifierNote: string
}

async function outsideTop40(): Promise<DrawOptions> {
  const players = await prisma.player.findMany({ where: { wtaRanking: { gte: QUALIFIER_MIN_RANK } }, select: { id: true } })
  return { main: null, qualifier: players.map(p => p.id), qualifierNote: `The draw isn't out yet: pick anyone ranked ${QUALIFIER_MIN_RANK} or below.` }
}

export async function drawOptions(wikipediaTitle: string | null): Promise<DrawOptions> {
  if (!wikipediaTitle) return outsideTop40()
  try {
    const params = new URLSearchParams({ action: 'parse', page: wikipediaTitle, prop: 'wikitext', format: 'json', formatversion: '2', redirects: '1' })
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': 'wta-fantasy/1.0 (private fantasy league; draw list)' },
      next: { revalidate: 1800 },
    })
    const text: unknown = (await res.json())?.parse?.wikitext
    if (typeof text !== 'string' || text.length > MAX_WIKITEXT_CHARS) return outsideTop40()

    const draw = parseDraw(text)
    const [players, aliases] = await Promise.all([prisma.player.findMany({ select: { id: true, name: true } }), prisma.playerAlias.findMany()])
    const idFor = new Map<string, string>(players.map(p => [nameKey(p.name), p.id]))
    for (const a of aliases) if (!idFor.has(a.alias)) idFor.set(a.alias, a.playerId)
    const ids = (keys: string[]) => keys.map(k => idFor.get(k)).filter((x): x is string => !!x)

    const inDraw = ids(draw.players.map(p => p.key))
    const main = inDraw.length >= MIN_DRAW_PLAYERS ? Array.from(new Set(inDraw)) : null

    const named = Array.from(new Set([...parseQualifierList(text).map(nameKey), ...draw.players.filter(p => p.qualifier).map(p => p.key)]))
    if (named.length) return { main, qualifier: ids(named), qualifierNote: 'Qualifiers named in the draw.' }
    if (inDraw.length) {
      const taken = new Set(inDraw)
      return { main, qualifier: players.map(p => p.id).filter(id => !taken.has(id)), qualifierNote: "Qualifiers aren't known yet: anyone not already in the main draw." }
    }
    return outsideTop40()
  } catch {
    return outsideTop40()
  }
}
