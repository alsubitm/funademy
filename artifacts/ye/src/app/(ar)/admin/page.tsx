import { canManageTeam, getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { AdminLogin } from '@/components/admin/AdminLogin';
import { AdminDashboard } from '@/components/admin/AdminDashboard';
import './page.css';

export const metadata = {
  title: 'لوحة التحكم | FunAdemy',
  robots: { index: false, follow: false }
};

export default async function AdminPage() {
  const session = await getAdminSession();

  if (!session) {
    return <AdminLogin />;
  }

  const programs = await prisma.program.findMany({ 
    orderBy: { position: 'asc' },
    select: { id: true, nameAr: true, nameEn: true }
  });
  
  return (
    <AdminDashboard
      programs={programs}
      me={{ kind: session.kind, name: session.name, staffId: session.staffId, canManageTeam: canManageTeam(session) }}
    />
  );
}