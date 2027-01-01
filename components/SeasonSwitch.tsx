import Link from 'next/link'

// Season picker: links, so every season has its own address
export function SeasonSwitch({ seasons, current, basePath }: { seasons: number[]; current: number; basePath: string }) {
  if (seasons.length < 2) return null
  return (
    <nav aria-label="Season" className="flex gap-2">
      {seasons.map(y => (
        <Link
          key={y}
          href={`${basePath}?season=${y}`}
          aria-current={y === current ? 'page' : undefined}
          className={`rounded-md border px-4 py-2 font-medium ${y === current ? 'bg-ink text-white border-ink' : 'bg-white border-line hover:border-muted/60'}`}
        >
          {y}
        </Link>
      ))}
    </nav>
  )
}
