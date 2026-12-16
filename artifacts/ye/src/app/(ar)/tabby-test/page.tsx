import { notFound } from 'next/navigation';
import { testConfig } from '@/lib/tabby-test';
import { Checkout } from './Checkout';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Tabby · Test',
  robots: { index: false, follow: false },
  referrer: 'strict-origin',
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (!testConfig()) notFound();
  const params = await searchParams;
  const price = Number(params.amount);
  const amount = price >= 0.01 && price < 1e8 ? Number(price.toFixed(2)) : 1950;
  const lang = params.lang === 'en' ? 'en' : 'ar';
  return <Checkout lang={lang} amount={amount} result={params.result} paymentId={params.payment_id} />;
}
