import { GuidePage, guideMetadata } from '@/components/guides/GuidePage';

// Search landing page (lib/guides.ts). Prices refresh from the owner panel.
export const revalidate = 300;
export const metadata = guideMetadata('coding-for-kids', 'ar');

export default function Page() {
  return <GuidePage slug="coding-for-kids" lang="ar" />;
}
