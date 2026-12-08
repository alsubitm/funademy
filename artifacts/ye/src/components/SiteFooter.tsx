import Link from 'next/link';
import { KiteMark, Wordmark } from '@/components/brand/FunAdemyMark';
import { YELogo } from '@/components/brand/YELogo';
import { dict } from '@/lib/i18n';
import { EmailLink, WhatsAppPhoneLink } from '@/components/ContactBits';
import { BRAND } from '@/lib/brand';
import { SocialLinks } from '@/components/SocialLinks';

export function SiteFooter({ lang }: { lang: 'ar' | 'en' }) {
  const d = dict[lang];
  const ar = lang === 'ar';
  const p = (path: string) => (ar ? path : `/en${path}`);

  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="fgrid">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <KiteMark size={44} />
              <Wordmark
                lang={lang}
                style={{ fontSize: 26, color: '#101a38', ['--wm-fun' as never]: '#101a38', ['--wm-ademy' as never]: '#1c54cb' }}
              />
            </div>
            <p className="text-sm mt-2 opacity-80" style={{ maxWidth: '300px' }}>
              {ar ? BRAND.taglineAr : BRAND.taglineEn}
            </p>
            {/* Official e² YE partner logo */}
            <div className="mt-5">
              <YELogo height={30} />
            </div>
          </div>
          <nav aria-labelledby="footer-platforms">
            <h4 id="footer-platforms">{ar ? 'المنصات' : 'Platforms'}</h4>
            <ul>
              <li><Link href={p('/portal')}>{ar ? 'بوابة الأهالي' : 'Parent portal'}</Link></li>
              <li><Link href={p('/book')}>{ar ? 'حجز مقعد' : 'Book a seat'}</Link></li>
              <li><Link href={p('/enroll')}>{ar ? 'الاشتراك الشهري' : 'Monthly enrollment'}</Link></li>
              <li><Link href={p('/consult')}>{ar ? 'استشارة مجانية' : 'Free consultation'}</Link></li>
            </ul>
          </nav>
          <nav aria-labelledby="footer-quicklinks">
            <h4 id="footer-quicklinks">{ar ? 'روابط سريعة' : 'Quick Links'}</h4>
            <ul>
              <li><Link href={p('/programs')}>{d.navPrograms}</Link></li>
              <li><Link href={p('/coding-for-kids')}>{ar ? 'برمجة للأطفال' : 'Coding for kids'}</Link></li>
              <li><Link href={p('/robotics-for-kids')}>{ar ? 'روبوت للأطفال' : 'Robotics for kids'}</Link></li>
              <li><Link href={p('/online-classes-for-kids')}>{ar ? 'دورات أونلاين للأطفال' : 'Online classes for kids'}</Link></li>
              <li><Link href={ar ? '/enroll' : '/en/enroll'}>{d.navPricing}</Link></li>
              <li><Link href={ar ? '/#faq' : '/en#faq'}>{ar ? 'الأسئلة الشائعة' : 'FAQ'}</Link></li>
              <li><Link href={p('/blog')}>{ar ? 'المدونة' : 'Blog'}</Link></li>
              <li><Link href={p('/watanona')}>{ar ? 'حملة وطنّونا' : 'Watanona Campaign'}</Link></li>
              <li><Link href={p('/contact')}>{ar ? 'تواصل معنا' : 'Contact us'}</Link></li>
            </ul>
          </nav>
          <nav aria-labelledby="footer-contact">
            <h4 id="footer-contact">{ar ? 'تواصل معنا' : 'Contact'}</h4>
            <ul>
              <li><WhatsAppPhoneLink prefix="WhatsApp: " /></li>
              <li><EmailLink prefix="Email: " /></li>
            </ul>
            <h4 style={{ marginTop: 18 }} id="footer-policies">{ar ? 'السياسات والامتثال' : 'Policies & Compliance'}</h4>
            <ul aria-labelledby="footer-policies">
              <li><Link href={p('/privacy')}>{ar ? 'سياسة الخصوصية' : 'Privacy policy'}</Link></li>
              <li><Link href={p('/terms')}>{ar ? 'الشروط والأحكام' : 'Terms & conditions'}</Link></li>
            </ul>
          </nav>
        </div>
        <div className="v3-footer-big" aria-hidden="true">Fun<span>Ademy</span><b>✳</b></div>
        <SocialLinks lang={lang} />
        <div className="fbot">
          <span>{BRAND.creditLine}</span>
          <span>{BRAND.copyright(new Date().getFullYear())}</span>
          <span>{BRAND.legoDisclaimer}</span>
        </div>
      </div>
    </footer>
  );
}
