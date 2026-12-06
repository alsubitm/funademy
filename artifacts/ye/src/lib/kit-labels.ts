/** Kit shipment status labels for staff lists (admin and instructor). Pure: safe in client components. */
export const KIT_STATUS_LABEL: Record<'ar' | 'en', Record<string, string>> = {
  ar: { to_ship: 'بانتظار الشحن', shipped: 'تم الشحن', delivered: 'وصل الطقم', returned: 'مُرتجع', cancelled: 'ملغى' },
  en: { to_ship: 'To ship', shipped: 'Shipped', delivered: 'Delivered', returned: 'Returned', cancelled: 'Cancelled' },
};

export function kitStatusLabel(status: string | null | undefined, lang: 'ar' | 'en' = 'ar'): string {
  if (!status) return lang === 'ar' ? 'بلا طقم' : 'No kit';
  return KIT_STATUS_LABEL[lang][status] ?? status;
}
