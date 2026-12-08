import { GuidePage, guideMetadata } from '@/components/guides/GuidePage';

// Search landing page (lib/guides.ts). Prices refresh from the owner panel.
export const revalidate = 300;
export const metadata = guideMetadata('online-classes-for-kids', 'en');

export default function Page() {
  return <GuidePage slug="online-classes-for-kids" lang="en" />;
}
