// Does the tournament's Wikipedia draw page exist yet? Members can only pick once it does.
// Cached for 30 minutes; if Wikipedia can't be reached we don't block picks.
export async function drawPageExists(wikipediaTitle: string | null): Promise<boolean> {
  if (!wikipediaTitle) return false
  try {
    const params = new URLSearchParams({ action: 'query', titles: wikipediaTitle, redirects: '1', format: 'json', formatversion: '2' })
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': 'wta-fantasy/1.0 (private fantasy league; draw page check)' },
      next: { revalidate: 1800 },
    })
    if (!res.ok) return true
    const page = (await res.json())?.query?.pages?.[0]
    return !!page && !page.missing && !page.invalid
  } catch {
    return true
  }
}

export const NO_DRAW_PAGE = 'Draw currently not available. Picks open once the draw is out.'
