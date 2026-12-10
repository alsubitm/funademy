import { getOwnerSession } from '@/lib/owner-auth';
import { OwnerLogin } from '@/components/owner/OwnerLogin';
import { OwnerPanel } from '@/components/owner/OwnerPanel';
import { prisma } from '@/lib/db';
import '../admin/page.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'لوحة المالك | FunAdemy',
  robots: { index: false, follow: false },
};

/** Owner control panel: the owner's own sections plus every admin section and user controls. */
export default async function OwnerPage() {
  const session = await getOwnerSession();
  if (!session) return <OwnerLogin />;
  const programs = await prisma.program.findMany({ orderBy: { position: 'asc' }, select: { id: true, nameAr: true, nameEn: true } });
  return <OwnerPanel programs={programs} />;
}
