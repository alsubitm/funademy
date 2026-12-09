import { BlogAdSense } from '@/components/ads/AdSense';
import { BlogAdsBoundary } from '@/components/ads/BlogAdsBoundary';

/** Blog pages (list and articles) carry Google AdSense; no other page does. */
export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <BlogAdSense />
      {/* Leaving the blog after the ads loaded = a fresh page without them. */}
      <BlogAdsBoundary />
    </>
  );
}
