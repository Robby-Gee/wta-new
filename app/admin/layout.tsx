import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'
import { AdminTabs } from '@/components/AdminTabs'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await requireAdmin())) redirect('/')
  return (
    <>
      <div className="band">
        <div className="wrap pt-10 md:pt-12">
          <h1 className="text-3xl sm:text-[2.6rem] leading-tight mb-6">Admin</h1>
          <AdminTabs />
        </div>
      </div>
      {children}
    </>
  )
}
