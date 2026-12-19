'use client';
import { WA_DEFAULT_AR } from '@/lib/constants';
import { track } from '@/lib/tracking';
import { useContact } from '@/components/SiteSettingsProvider';

export function WhatsAppFloat({ lang }: { lang: 'ar' | 'en' }) {
  const { waLink } = useContact();
  const msg = lang === 'ar' ? WA_DEFAULT_AR : 'Hello! I have a question about FunAdemy programs.';
  const link = waLink(msg);

  const handleClick = () => {
    track('contact', { location: 'floating_button' });
    fetch('/svc/clicks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'whatsapp', page: 'home' }),
    }).catch(() => {});
  };

  return (
    <a href={link} className="wa" onClick={handleClick} target="_blank" rel="noopener noreferrer"
       aria-label={lang === 'ar' ? 'تواصل عبر واتساب (يفتح في نافذة جديدة)' : 'Chat on WhatsApp (opens in new tab)'}>
      <div className="pulse"></div>
      <svg viewBox="0 0 24 24">
        <path d="M12.031 0C5.385 0 .003 5.383.003 12.03c0 2.124.553 4.195 1.605 6.02L0 24l6.096-1.597c1.765.952 3.753 1.454 5.932 1.454h.005c6.643 0 12.025-5.383 12.025-12.03S18.675 0 12.031 0zm0 21.84c-1.802 0-3.56-.484-5.1-1.4l-.365-.216-3.791.993.993-3.791-.216-.365c-.917-1.54-1.4-3.298-1.4-5.1 0-5.46 4.442-9.902 9.902-9.902s9.902 4.442 9.902 9.902-4.442 9.902-9.902 9.902z" />
        <path d="M17.472 14.37c-.297-.15-1.763-.872-2.036-.971-.274-.1-.472-.15-.67.15-.198.298-.767.971-.94 1.17-.174.198-.348.223-.646.075-.297-.15-1.258-.464-2.395-1.302-.885-.653-1.482-1.46-1.656-1.758-.174-.298-.019-.46.13-.608.134-.134.297-.348.446-.522.15-.174.198-.298.297-.496.1-.198.05-.373-.025-.522-.075-.15-.67-1.614-.917-2.21-.241-.582-.486-.503-.67-.512-.174-.008-.372-.008-.57-.008s-.521.074-.794.373c-.273.298-1.042 1.02-1.042 2.485s1.066 2.882 1.215 3.081c.15.198 2.102 3.208 5.093 4.498.712.308 1.266.492 1.698.63.714.228 1.365.195 1.879.118.576-.086 1.763-.72 2.012-1.416.248-.696.248-1.29.174-1.416-.075-.124-.273-.198-.57-.348z" />
      </svg>
    </a>
  );
}
