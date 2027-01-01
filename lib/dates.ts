// All dates on the site are shown in UK format and UK time.
const UK = 'Europe/London'

export function formatDate(d: Date | string): string {
  return new Date(d).toLocaleDateString('en-GB', { timeZone: UK, day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatShortDate(d: Date | string): string {
  return new Date(d).toLocaleDateString('en-GB', { timeZone: UK, weekday: 'short', day: 'numeric', month: 'short' })
}

export function formatDateTime(d: Date | string): string {
  const date = new Date(d)
  const day = date.toLocaleDateString('en-GB', { timeZone: UK, weekday: 'short', day: 'numeric', month: 'short' })
  const time = date.toLocaleTimeString('en-GB', { timeZone: UK, hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}

// "in 2 days", "in 5 hours", "in 12 minutes"
export function timeUntil(d: Date | string, now: Date = new Date()): string {
  const ms = new Date(d).getTime() - now.getTime()
  if (ms <= 0) return 'closed'
  const mins = Math.floor(ms / 60000)
  if (mins < 60) return `in ${mins} minute${mins === 1 ? '' : 's'}`
  const hours = Math.floor(mins / 60)
  if (hours < 48) return `in ${hours} hour${hours === 1 ? '' : 's'}`
  const days = Math.floor(hours / 24)
  return `in ${days} days`
}
