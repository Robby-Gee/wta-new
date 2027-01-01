// Every page except the home page, sign-in and register needs a signed-in member.
// (API routes check the session themselves and return 401.)
import { withAuth } from 'next-auth/middleware'

export default withAuth({ pages: { signIn: '/login' } })

export const config = {
  matcher: ['/dashboard/:path*', '/tournaments/:path*', '/picks/:path*', '/leaderboard/:path*', '/rankings/:path*', '/seasons/:path*', '/admin/:path*'],
}
