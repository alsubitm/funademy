'use client';

import { useContact, useSiteSettings } from '@/components/SiteSettingsProvider';

/** Contact details and banner that follow the owner panel's settings (usable in server pages). */
export function PhoneLink({ className }: { className?: string }) {
  const c = useContact();
  return <a href={`tel:+${c.whatsapp}`} className={className} dir="ltr">{c.phoneDisplay}</a>;
}

export function EmailLink({ className, prefix = '' }: { className?: string; prefix?: string }) {
  const c = useContact();
  return <a href={`mailto:${c.email}`} className={className}>{prefix}{c.email}</a>;
}

export function WhatsAppLink({ className, children, message }: { className?: string; children: React.ReactNode; message?: string }) {
  const c = useContact();
  return <a href={message ? c.waLink(message) : `https://wa.me/${c.whatsapp}`} className={className}>{children}</a>;
}

export function WhatsAppPhoneLink({ className, prefix = '' }: { className?: string; prefix?: string }) {
  const c = useContact();
  return <a href={`https://wa.me/${c.whatsapp}`} className={className}>{prefix}{c.phoneDisplay}</a>;
}

/** The text at the left/right of the thin top bar; hidden when the owner turns the banner off. */
export function TopBannerText({ lang }: { lang: 'ar' | 'en' }) {
  const s = useSiteSettings();
  if (!s['banner.show']) return <span />;
  return <span data-testid="text-top-banner">{lang === 'ar' ? s['banner.ar'] : s['banner.en']}</span>;
}

/** Site-wide notice (e.g. Eid holiday) — shown above every public page when switched on. */
export function SiteNoticeBar({ lang }: { lang: 'ar' | 'en' }) {
  const s = useSiteSettings();
  const text = lang === 'ar' ? s['notice.ar'] : s['notice.en'];
  if (!s['notice.show'] || !text) return null;
  return (
    <div role="status" dir={lang === 'ar' ? 'rtl' : 'ltr'} data-testid="text-site-notice"
      style={{ background: '#FFCA17', color: '#101A38', fontWeight: 700, textAlign: 'center', padding: '10px 16px', fontSize: 15 }}>
      {text}
    </div>
  );
}

const CLOSED_COPY = {
  trial: {
    ar: { title: 'حجز الحصة التجريبية متوقف مؤقتاً', body: 'راسلنا على واتساب وسنرتّب لطفلك موعداً مناسباً.', cta: 'راسلنا على واتساب', msg: 'مرحباً! أريد حجز حصة تجريبية مجانية لطفلي' },
    en: { title: 'Free trial booking is paused for now', body: 'Message us on WhatsApp and we will arrange a time for your child.', cta: 'Message us on WhatsApp', msg: 'Hello! I would like to book a free trial class for my child.' },
  },
  enroll: {
    ar: { title: 'التسجيل الجديد متوقف مؤقتاً', body: 'راسلنا على واتساب وسنخبرك فور فتح التسجيل. تجديد الاشتراكات الحالية مستمر من حساب العائلة.', cta: 'راسلنا على واتساب', msg: 'مرحباً! أريد التسجيل في برامج فناديمي' },
    en: { title: 'New enrollment is paused for now', body: 'Message us on WhatsApp and we will tell you when it reopens. Existing subscriptions renew as usual from the family account.', cta: 'Message us on WhatsApp', msg: 'Hello! I would like to enroll in FunAdemy programs.' },
  },
} as const;

/** Owner-panel switches: shows a friendly "paused" card instead of the form when switched off. */
export function SwitchGate({ kind, lang, children }: { kind: 'trial' | 'enroll'; lang: 'ar' | 'en'; children: React.ReactNode }) {
  const s = useSiteSettings();
  const c = useContact();
  const open = kind === 'trial' ? s['switch.trialBookingOpen'] : s['switch.enrollmentOpen'];
  if (open) return <>{children}</>;
  const t = CLOSED_COPY[kind][lang];
  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} data-testid={`panel-${kind}-closed`}
      style={{ maxWidth: 560, margin: '32px auto', padding: 28, borderRadius: 24, background: '#fff', border: '2px solid #FFCA17', textAlign: 'center' }}>
      <h2 style={{ fontSize: 24, fontWeight: 800, color: '#101A38', marginBottom: 8 }}>{t.title}</h2>
      <p style={{ color: '#5F6B92', marginBottom: 20 }}>{t.body}</p>
      {/* Self-styled: the page-wide `.wa` class is the FLOATING WhatsApp button. */}
      <a href={c.waLink(t.msg)} target="_blank" rel="noopener noreferrer" data-testid={`link-${kind}-closed-whatsapp`}
        style={{ display: 'inline-block', background: '#25D366', color: '#fff', fontWeight: 800, padding: '14px 28px', borderRadius: 999, textDecoration: 'none' }}>
        {t.cta}
      </a>
    </div>
  );
}
