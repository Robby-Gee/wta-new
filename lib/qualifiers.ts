import { prisma } from './prisma'
import { nameKey } from './names'
import { parseDraw, parseQualifierList, MAX_WIKITEXT_CHARS } from './draw'

// Qualifier-pick options for a tournament, from its Wikipedia draw (cached for 30 minutes).
// - Once qualifiers are named (Qualifiers list, or "Q" in the draw): just them.
// - Before that: everyone except players already in the main draw.
// - No draw yet: anyone ranked outside the top 40 (players ranked higher go straight into the main draw).
export const QUALIFIER_MIN_RANK = 41

async function outsideTop40(note: string) {
  const players = await prisma.player.findMany({ where: { wtaRanking: { gte: QUALIFIER_MIN_RANK } }, select: { id: true } })
  return { playerIds: players.map(p => p.id), note }
}

export async function qualifierOptions(wikipediaTitle: string | null): Promise<{ playerIds: string[] | null; note: string }> {
  const fallback = `The draw isn't out yet: pick anyone ranked ${QUALIFIER_MIN_RANK} or below.`
  if (!wikipediaTitle) return outsideTop40(fallback)
  try {
    const params = new URLSearchParams({ action: 'parse', page: wikipediaTitle, prop: 'wikitext', format: 'json', formatversion: '2', redirects: '1' })
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': 'wta-fantasy/1.0 (private fantasy league; qualifier list)' },
      next: { revalidate: 1800 },
    })
    const text: unknown = (await res.json())?.parse?.wikitext
    if (typeof text !== 'string' || text.length > MAX_WIKITEXT_CHARS) return outsideTop40(fallback)

    const draw = parseDraw(text)
    const [players, aliases] = await Promise.all([prisma.player.findMany({ select: { id: true, name: true } }), prisma.playerAlias.findMany()])
    const idFor = new Map<string, string>(players.map(p => [nameKey(p.name), p.id]))
    for (const a of aliases) if (!idFor.has(a.alias)) idFor.set(a.alias, a.playerId)
    const ids = (keys: string[]) => keys.map(k => idFor.get(k)).filter((x): x is string => !!x)

    const named = Array.from(new Set([...parseQualifierList(text).map(nameKey), ...draw.players.filter(p => p.qualifier).map(p => p.key)]))
    if (named.length) return { playerIds: ids(named), note: 'Qualifiers named in the draw.' }
    const inMainDraw = new Set(ids(draw.players.map(p => p.key)))
    if (inMainDraw.size) {
      const all = players.map(p => p.id).filter(id => !inMainDraw.has(id))
      return { playerIds: all, note: 'Qualifiers aren\'t known yet: anyone not already in the main draw.' }
    }
    return outsideTop40(fallback)
  } catch {
    return outsideTop40(fallback)
  }
}
