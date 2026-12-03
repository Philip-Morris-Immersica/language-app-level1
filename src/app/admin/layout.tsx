import { redirect } from 'next/navigation';
import { getAdminAuthState } from '@/lib/admin/getCurrentAdmin';
import { AdminSidebar } from '@/components/admin/AdminSidebar';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAdminAuthState();
  if (auth.state === 'none') redirect('/login');
  if (auth.state === 'needs2fa') redirect('/admin-verify');

  return (
    <div className="min-h-screen bg-gray-50 flex">
      <AdminSidebar role={auth.admin.role} />
      <main className="flex-1 overflow-auto p-6 md:p-8">
        {children}
      </main>
    </div>
  );
}
