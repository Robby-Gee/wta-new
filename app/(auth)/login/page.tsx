'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import Link from 'next/link'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      })

      if (result?.error) {
        setError('Invalid email or password')
        setLoading(false)
      } else {
        // One full page load straight to where they were going (or the dashboard), so the header
        // picks up the new session without rendering the dashboard twice
        const next = new URLSearchParams(window.location.search).get('callbackUrl') ?? ''
        let path = '/dashboard'
        try {
          const u = new URL(next, window.location.origin)
          if (u.origin === window.location.origin && u.pathname !== '/login') path = u.pathname + u.search
        } catch {}
        window.location.assign(path)
      }
    } catch {
      setError('Something went wrong')
      setLoading(false)
    }
  }

  return (
    <div className="wrap py-14"><div className="max-w-md mx-auto">
      <div className="card p-8">
        <h1 className="text-3xl mb-6">Sign in</h1>

        {error && (
          <div role="alert" className="border border-loss/30 bg-white text-loss p-3 rounded-md mb-4 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="label block mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="label block mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn w-full py-3"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-sm text-muted">
          Don&apos;t have an account?{' '}
          <Link href="/register" className="link text-ink">
            Register
          </Link>
        </p>
      </div>
    </div>
    </div>
  )
}
