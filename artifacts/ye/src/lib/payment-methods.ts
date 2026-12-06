/**
 * How a payment was made, for labels on receipts, the portal and admin.
 * Online providers settle through pay-core; MANUAL methods are cash or bank
 * transfers that staff record by hand in the admin (never sent to a provider,
 * never refunded through one). Pure: safe in client components.
 */
export const MANUAL_PROVIDERS = ['manual_cash', 'manual_bank_transfer'] as const;
export type ManualProvider = (typeof MANUAL_PROVIDERS)[number];

export function isManualProvider(provider: string): provider is ManualProvider {
  return (MANUAL_PROVIDERS as readonly string[]).includes(provider);
}

const LABELS: Record<string, { ar: string; en: string }> = {
  moyasar_mada: { ar: 'مدى', en: 'Mada' },
  moyasar_applepay: { ar: 'Apple Pay', en: 'Apple Pay' },
  moyasar_stcpay: { ar: 'STC Pay', en: 'STC Pay' },
  tamara: { ar: 'تمارا', en: 'Tamara' },
  manual_cash: { ar: 'نقداً (سجّلته الإدارة)', en: 'Cash (recorded by staff)' },
  manual_bank_transfer: { ar: 'تحويل بنكي (سجّلته الإدارة)', en: 'Bank transfer (recorded by staff)' },
};

export function paymentMethodLabel(provider: string, lang: 'ar' | 'en' = 'ar'): string {
  return LABELS[provider]?.[lang] ?? provider;
}
