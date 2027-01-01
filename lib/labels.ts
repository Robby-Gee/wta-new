export const LEVEL_LABEL: Record<string, string> = {
  WTA_500: 'WTA 500',
  WTA_1000: 'WTA 1000',
  GRAND_SLAM: 'Grand Slam',
  WTA_FINALS: 'WTA Finals',
}

const UK = 'Europe/London'
const day = (d: Date) => Number(d.toLocaleDateString('en-GB', { timeZone: UK, day: 'numeric' }))
const month = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: UK, month: 'short' })

// "12 to 18 Oct", "26 Oct to 1 Nov"
export function dateRange(start: Date | string, end: Date | string): string {
  const a = new Date(start)
  const b = new Date(end)
  return month(a) === month(b) ? `${day(a)} to ${day(b)} ${month(b)}` : `${day(a)} ${month(a)} to ${day(b)} ${month(b)}`
}

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)
