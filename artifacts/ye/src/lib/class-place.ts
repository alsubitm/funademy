/**
 * Where a class or trial happens, in words. January 2027 is online only
 * (Google Meet), so online items must never fall back to the Riyadh
 * "in person" wording that `classroomLocation()` uses for empty locations.
 */
type Lang = 'ar' | 'en';

export const ONLINE_PLACE: Record<Lang, string> = {
  ar: 'أونلاين عبر Google Meet',
  en: 'Online via Google Meet',
};

/** Shown when an online class has no Meet link yet. */
export const LINK_SOON: Record<Lang, string> = {
  ar: 'رابط الحصة يظهر هنا قبل موعد الحصة',
  en: 'The class link will appear here before the class',
};

export function isOnlineFormat(format: string | null | undefined): boolean {
  return format === 'online';
}
