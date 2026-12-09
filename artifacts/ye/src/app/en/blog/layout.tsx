import { BlogAdSense } from '@/components/ads/AdSense';

/** Blog pages (list and articles) carry Google AdSense; no other page does. */
export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <BlogAdSense />
    </>
  );
}
