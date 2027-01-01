// Pick cutoffs: main-draw picks close at 00:00 venue time on the day the main draw starts;
// the qualifier pick closes exactly 24 hours later.

// Offset (ms) of a timezone from UTC at a given instant
function tzOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instant))
  const get = (t: string) => parseInt(parts.find(p => p.type === t)!.value, 10)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return asUtc - instant
}

// The UTC instant of 00:00 local time on `date` (YYYY-MM-DD) in `timeZone`
export function localMidnightUtc(date: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  let result = guess - tzOffsetMs(guess, timeZone)
  // Re-check in case a DST change sits between the guess and the result
  result = guess - tzOffsetMs(result, timeZone)
  return new Date(result)
}

export function computeCutoffs(mainDrawStart: string, timeZone: string) {
  const mainPicksCloseAt = localMidnightUtc(mainDrawStart, timeZone)
  const qualifierPicksCloseAt = new Date(mainPicksCloseAt.getTime() + 24 * 60 * 60 * 1000)
  return { mainPicksCloseAt, qualifierPicksCloseAt }
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz })
    return true
  } catch {
    return false
  }
}
