'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'

const LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/tournaments', label: 'Tournaments' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/rankings', label: 'Rankings' },
]

export function Navigation() {
  const { data: session, status } = useSession()
  const path = usePathname()
  const isCurrent = (href: string) => path === href || path.startsWith(`${href}/`) || (href === '/tournaments' && path.startsWith('/picks'))
  const item = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      aria-current={isCurrent(href) ? 'page' : undefined}
      className={`py-1 border-b-[3px] ${isCurrent(href) ? 'border-mint' : 'border-transparent hover:border-line'}`}
    >
      {label}
    </Link>
  )

  return (
    <header className="bg-white">
      <nav aria-label="Main" className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-5">
        <Link href={session ? '/dashboard' : '/'} className="font-semibold">
          WTA Fantasy League
        </Link>
        {status !== 'loading' && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {session ? (
              <>
                {LINKS.map(l => item(l.href, l.label))}
                {session.user.isAdmin && item('/admin', 'Admin')}
                {session.user.id && item(`/leaderboard/${session.user.id}`, session.user.name || 'You')}
                <button onClick={() => signOut({ callbackUrl: '/' })} className="text-muted hover:text-ink">
                  Sign out
                </button>
              </>
            ) : (
              <>
                {item('/login', 'Sign in')}
                <Link href="/register" className="btn py-2">Join the league</Link>
              </>
            )}
          </div>
        )}
      </nav>
    </header>
  )
}
