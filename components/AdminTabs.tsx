'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { href: '/admin/tournaments', label: 'Tournaments' },
  { href: '/admin/rankings', label: 'Rankings' },
  { href: '/admin/results', label: 'Results' },
  { href: '/admin/users', label: 'Members' },
]

export function AdminTabs() {
  const path = usePathname()
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-x-8 gap-y-2">
      {TABS.map(t => {
        const current = path.startsWith(t.href) || (t.href === '/admin/tournaments' && path.startsWith('/admin/picks'))
        return (
          <Link key={t.href} href={t.href} aria-current={current ? 'page' : undefined}
            className={`pb-3 border-b-[3px] font-medium ${current ? 'border-mint' : 'border-transparent hover:border-line'}`}>
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}
