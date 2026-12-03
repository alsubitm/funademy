/**
 * Human-friendly trial date/time in Riyadh time (Saudi Arabia is UTC+03:00,
 * no DST). Pure: safe on the server and in client components. Arabic uses the
 * Gregorian calendar with Arabic-Indic digits, e.g. «الأحد، ٣ يناير ٢٠٢٧ — ٤:٠٠ م».
 */
const TZ = 'Asia/Riyadh';
const LOCALE = { ar: 'ar-SA-u-ca-gregory-nu-arab', en: 'en-GB' } as const;

export function formatTrialDate(at: Date, lang: 'ar' | 'en'): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(at);
}

export function formatTrialTime(at: Date, lang: 'ar' | 'en'): string {
  return new Intl.DateTimeFormat(lang === 'ar' ? LOCALE.ar : 'en-US', {
    timeZone: TZ, hour: 'numeric', minute: '2-digit',
  }).format(at);
}

export function formatTrialWhen(at: Date, lang: 'ar' | 'en'): string {
  return `${formatTrialDate(at, lang)} — ${formatTrialTime(at, lang)}`;
}
