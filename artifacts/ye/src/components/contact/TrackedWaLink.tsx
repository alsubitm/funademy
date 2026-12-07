'use client';

import { track } from '@/lib/tracking';
import { useContact } from '@/components/SiteSettingsProvider';

type Props = {
  msg: string;
  className?: string;
  children: React.ReactNode;
};

export function TrackedWaLink({ msg, className, children }: Props) {
  const { waLink } = useContact();
  const link = waLink(msg);

  const handleClick = () => {
    track('contact', { location: 'contact_page' });
    fetch('/svc/clicks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'whatsapp', page: '/contact' }),
    }).catch(() => {});
  };

  return (
    <a href={link} className={className} onClick={handleClick} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
