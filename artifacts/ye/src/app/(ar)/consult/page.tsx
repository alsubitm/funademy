import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { SandStripe } from '@/components/SandStripe';
import { WhatsAppFloat } from '@/components/WhatsAppFloat';
import { ConsultFlow } from '@/components/consult/ConsultFlow';
import { consultDict } from './dict';
import '../book/page.css';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';
import { withSeo } from '@/lib/site-seo';

const _consultBase = siteUrl();
const baseMetadata = (): Metadata => buildPageMetadata({
  title: 'حجز موعد استشارة',
  description: 'احجز موعد استشارة مجانية عبر Google Meet لمساعدتك في اختيار البرنامج الأنسب لطفلك.',
  openGraph: {
    type: 'website',
    locale: 'ar_SA',
    title: 'حجز موعد استشارة | FunAdemy',
    description: 'احجز موعد استشارة مجانية عبر Google Meet لمساعدتك في اختيار البرنامج الأنسب لطفلك.',
    images: [{ url: `${_consultBase}/og-default.jpg`, width: 1200, height: 630, alt: 'FunAdemy' }],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@funademy',
    title: 'حجز موعد استشارة | FunAdemy',
    description: 'احجز موعد استشارة مجانية عبر Google Meet لمساعدتك في اختيار البرنامج الأنسب لطفلك.',
    images: [`${_consultBase}/og-default.jpg`],
  },
  alternates: {
    canonical: `${_consultBase}/consult`,
    languages: {
      'ar-SA': `${_consultBase}/consult`,
      'en-SA': `${_consultBase}/en/consult`,
      'x-default': `${_consultBase}/consult`,
    },
  },
}, 'ar');

/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('consult', 'ar', baseMetadata());
}


export default function ConsultPage() {
  const d = consultDict.ar;
  return (
    <>
      <SiteHeader lang="ar" />
      <SandStripe />
      <main id="main-content" className="book-pg">
        <div className="bpgrid light"></div>
        <div className="wrap" style={{ position: 'relative', paddingTop: '60px' }}>
          <div style={{ textAlign: 'center' }}>
            <span className="kick" style={{ color: 'var(--blue)', borderColor: 'var(--blue)' }}>{d.kick}</span>
            <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '32px' }}>{d.title}</h1>
            <p className="sub" style={{ margin: '8px auto 0' }}>{d.desc}</p>
          </div>
          <ConsultFlow lang="ar" />
        </div>
      </main>
      <WhatsAppFloat lang="ar" />
      <SiteFooter lang="ar" />
    </>
  );
}
