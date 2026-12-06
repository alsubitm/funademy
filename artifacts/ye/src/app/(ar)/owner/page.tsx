import { getOwnerSession } from '@/lib/owner-auth';
import { OwnerLogin } from '@/components/owner/OwnerLogin';
import { OwnerPanel } from '@/components/owner/OwnerPanel';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'لوحة المالك | FunAdemy',
  robots: { index: false, follow: false },
};

/** Owner control panel — separate from the staff/instructor admin (/admin). */
export default async function OwnerPage() {
  const session = await getOwnerSession();
  return session ? <OwnerPanel /> : <OwnerLogin />;
}
