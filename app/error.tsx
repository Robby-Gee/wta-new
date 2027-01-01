'use client'

// Shown instead of "Application error" when a page fails to load.
// (In production Next.js hides the underlying message, so this covers the common cause too:
// the free Supabase database pausing after a quiet week, or being busy.)
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-xl mx-auto py-16 px-4 text-center">
      <h1 className="text-2xl font-bold mb-3">This page didn&apos;t load</h1>
      <p className="text-gray-600 mb-6">
        The league&apos;s database may be waking up after a quiet spell or be busy for a moment. Please try again in a
        minute. If it keeps happening, let Robby know.
      </p>
      <button onClick={reset} className="bg-wta-purple text-white px-6 py-2 rounded-lg">
        Try again
      </button>
      {error.digest && <p className="text-xs text-gray-400 mt-6">Reference: {error.digest}</p>}
    </div>
  )
}
