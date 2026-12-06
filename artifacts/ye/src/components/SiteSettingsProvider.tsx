'use client';

import { createContext, useContext } from 'react';
import { defaultSettings, publicSettings, type PublicSiteSettings } from '@/lib/site-settings-defs';

/**
 * The owner panel's public settings (contact, banner, switches, offer numbers,
 * tracking IDs), read on the server by the root layouts and handed to client
 * components here. Without a provider (tests, isolated renders) the code
 * defaults are used, so nothing ever breaks.
 */
const Ctx = createContext<PublicSiteSettings | null>(null);
let fallback: PublicSiteSettings | null = null;

export function SiteSettingsProvider({ value, children }: { value: PublicSiteSettings; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSiteSettings(): PublicSiteSettings {
  const v = useContext(Ctx);
  if (v) return v;
  fallback ??= publicSettings(defaultSettings());
  return fallback;
}

/** wa.me link for the current WhatsApp number. */
export function waLinkFor(number: string, message: string) {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function useContact() {
  const s = useSiteSettings();
  return {
    whatsapp: s['contact.whatsapp'],
    phoneDisplay: s['contact.phoneDisplay'],
    email: s['contact.email'],
    waLink: (message: string) => waLinkFor(s['contact.whatsapp'], message),
  };
}
