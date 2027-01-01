import { getServerSession } from 'next-auth'
import { authOptions } from './auth'
import { prisma } from './prisma'

// Check admin rights against the database, not just the sign-in token,
// so removing someone's admin takes effect immediately.
export async function requireAdmin() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, isAdmin: true } })
  return user?.isAdmin ? { session, userId: user.id } : null
}
