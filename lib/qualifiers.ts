import { prisma } from './prisma'
import { nameKey } from './names'
import { parseDraw, parseQualifierList, MAX_WIKITEXT_CHARS } from './draw'

// Qualifier-pick options for a tournament, from its Wikipedia draw (cached for 30 minutes).
// - Once qualifiers are named (Qualifiers list, or "Q" in the draw): just them.
// - Before that: everyone except players already in the main draw.
// - No page or it can't be read: everyone (null).
export async function qualifierOptions(wikipediaTitle: string | null): Promise<{ playerIds: string[] | null; note: string }> {
  if (!wikipediaTitle) return { playerIds: null, note: 'Search all players.' }
  try {
    const params = new URLSearchParams({ action: 'parse', page: wikipediaTitle, prop: 'wikitext', format: 'json', formatversion: '2', redirects: '1' })
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': 'wta-fantasy/1.0 (private fantasy league; qualifier list)' },
      next: { revalidate: 1800 },
    })
    const text: unknown = (await res.json())?.parse?.wikitext
    if (typeof text !== 'string' || text.length > MAX_WIKITEXT_CHARS) return { playerIds: null, note: 'Search all players (the draw page isn\'t available yet).' }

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
    return { playerIds: null, note: 'Search all players (the draw isn\'t out yet).' }
  } catch {
    return { playerIds: null, note: 'Search all players.' }
  }
}
