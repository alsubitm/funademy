import { LegalShell } from '@/components/legal/LegalShell';
import { CookieChoiceButton } from '@/components/tracking/Tracking';
import { EMAIL, PHONE_DISPLAY, WHATSAPP_NUMBER } from '@/lib/constants';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';

const _privacyBase = siteUrl();
export const metadata = buildPageMetadata({
  title: 'Privacy Policy',
  description:
    'Learn how FunAdemy collects, protects and uses family and child data in line with the Saudi Personal Data Protection Law (PDPL).',
  openGraph: {
    type: 'website',
    locale: 'en_SA',
    title: 'Privacy Policy | FunAdemy',
    description: 'How FunAdemy collects, protects and uses family and child data.',
    images: [{ url: `${_privacyBase}/og-default.jpg`, width: 1200, height: 630, alt: 'FunAdemy' }],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@funademy',
    title: 'Privacy Policy | FunAdemy',
    description: 'How FunAdemy collects, protects and uses family and child data.',
    images: [`${_privacyBase}/og-default.jpg`],
  },
  alternates: {
    canonical: `${_privacyBase}/en/privacy`,
    languages: {
      'ar-SA': `${_privacyBase}/privacy`,
      'en-SA': `${_privacyBase}/en/privacy`,
      'x-default': `${_privacyBase}/privacy`,
    },
  },
}, 'en');

export default function PrivacyPageEn() {
  return (
    <LegalShell
      lang="en"
      kick="PRIVACY POLICY"
      title="Privacy Policy"
      intro="Your family's privacy matters to us. This policy explains what we collect, why, and how we protect it."
      updated="Last updated: December 2026"
    >
      <h2>What we collect</h2>
      <ul>
        <li><strong>Parent data:</strong> name, mobile number (for OTP login) and email if you provide it.</li>
        <li><strong>Child data:</strong> name and age group to pick the right program, plus learning progress (completed lessons, XP, badges).</li>
        <li><strong>Booking & payment data:</strong> booked courses, subscriptions and invoices. Payments are processed by licensed providers (Moyasar and Tamara) — <strong>we never store card numbers</strong>.</li>
        <li><strong>Technical data:</strong> essential cookies for secure login sessions only — no advertising cookies.</li>
        <li><strong>Assistant chats:</strong> if you consent to using the assistant, we process your message text and store chat history to answer and follow up on your request. Do not send card numbers or sensitive payment details in chat.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>Managing bookings, subscriptions, attendance and make-up sessions.</li>
        <li>Showing your children's learning progress in the parent portal and resource library.</li>
        <li>Contacting you about class times, reminders and renewals.</li>
        <li>Creating Google Calendar invites for consultations you book.</li>
        <li>Answering questions through the assistant, and carrying out an action only after showing a clear confirmation card and receiving your confirmation.</li>
      </ul>

      <h2>Public Watanona wall</h2>
      <p>Optional messages require parental consent and moderation before publication. The child's name is not displayed; the author is shown as FunAdemy. Do not include personal details in the message. Request removal using the contact details below. Older submissions without recorded publication consent are not shown publicly.</p>
      <h2>AI assistant</h2>
      <p>Assistant messages are sent to an OpenAI model through Replit AI to generate answers, not processed exclusively within this website. Do not send sensitive personal information or unnecessary child details. Chat records have expiry dates; physical deletion may be delayed until cleanup runs. Contact us about retention and deletion. Processing locations and provider terms require academy review; we do not promise Saudi-only processing.</p>
      <h2>Cookies and ad measurement</h2>
      <p>
        Only after you agree, we use measurement tools from Meta (Instagram and Facebook), Snapchat, TikTok and Google to
        learn which of our ads brought families to us. They record page visits and events such as booking a free trial,
        completing an enrollment (with the amount paid) or tapping WhatsApp. We do not send them your name or
        your child&apos;s details. For TikTok only, when you book or pay, our server sends your phone number and email
        converted into an unreadable code (a SHA-256 hash) so TikTok can match the booking to its ad. If you choose &ldquo;No thanks&rdquo;, the Meta, Snapchat and TikTok tools never load, and Google&apos;s tag (Google Analytics) runs only in its privacy mode: no cookies and no ad data, just anonymous signals (including an anonymous signal when a free trial is booked). We keep only the details of the ad
        campaign or website you arrived from (and the ad&apos;s click reference) on your device, for 90 days.
        When you book a free trial, we save with the booking how you found us (for example &ldquo;Google ad&rdquo;, &ldquo;Google search&rdquo; or
        &ldquo;Instagram&rdquo;) and the campaign name, so we can see which ads actually help families.
        When you book a free trial after clicking a Google ad, we save the ad&apos;s click reference with the booking and send it to Google
        with the booking time only, to measure the ad. We never send your name, phone number or your child&apos;s details. We do not send
        it if you chose &ldquo;No thanks&rdquo; on the cookie notice.
      </p>
      <p>
        We also count page visits and anonymous steps (such as booking a free trial or completing a payment) with a
        statistics tool from our hosting platform, Replit. It uses no cookies and stores no name, phone number or child
        details, so it runs without the ad consent.
      </p>
      <h2>Blog ads (Google AdSense)</h2>
      <p>
        Only our blog pages show ads, from Google AdSense; there are no ads on the home page, programme pages, booking and
        payment pages or the children&apos;s areas. If you accept cookies, Google may show you personalised ads; if you do not,
        we ask Google for non-personalised ads, and Google may then use limited cookies to prevent fraud and cap how often an ad
        is shown. More on how Google uses data: <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">How Google uses information from sites that use its services</a>.
      </p>
      <CookieChoiceButton lang="en" />
      <h2>Children's data protection</h2>
      <p>
        The resource library is designed so children never enter personal contact details. Kids sign in
        with a PIN created and managed by the parent from the parent portal. Child data is never shown to other
        users and children are never shown ads.
      </p>

      <h2>Sharing</h2>
      <p>
        We do not sell your data or share it with marketers. We share only the minimum needed with operational
        providers: licensed payment gateways (Moyasar, Tamara) and the calendar service for consultations. We may
        disclose data where Saudi law requires it.
      </p>

      <h2>Your rights</h2>
      <p>
        Under the Saudi Personal Data Protection Law (PDPL) you may request access to, correction of, or deletion
        of your data. Contact us and we will respond within a reasonable time.
      </p>

      <div className="card-note">
        <strong>Privacy contact:</strong>
        <br />
        WhatsApp: <a href={`https://wa.me/${WHATSAPP_NUMBER}`} dir="ltr">{PHONE_DISPLAY}</a> · Email:{' '}
        <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
      </div>
    </LegalShell>
  );
}
