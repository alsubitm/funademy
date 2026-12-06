/**
 * Staff-sent WhatsApp messages (click-to-chat). Nothing is sent by the
 * server: the admin opens wa.me with a prefilled Arabic message and presses
 * send in their own WhatsApp. Pure: safe in client components.
 */
import { formatTrialWhen } from './trial-when';
import { ONLINE_PLACE } from './class-place';

/** Digits only, international form (9665XXXXXXXX) as wa.me expects; null if unusable. */
export function whatsappPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const compact = ascii.replace(/[\s\-().‎‏⁦-⁩]/g, '');
  const saudi = compact.match(/^(?:\+966|00966|966|0)?(5\d{8})$/);
  if (saudi) return `966${saudi[1]}`;
  const intl = compact.match(/^(?:\+|00)([1-9]\d{7,14})$/);
  return intl ? intl[1] : null;
}

export type TrialMessageInput = {
  parentName?: string | null;
  childName: string;
  programName: string;
  startsAt: Date | string | null;
  meetUrl?: string | null;
};

/** Arabic reminder with the child, programme, Riyadh date/time and the Meet link. */
export function trialWhatsAppMessage(input: TrialMessageInput): string {
  const at = input.startsAt ? new Date(input.startsAt) : null;
  const when = at && !Number.isNaN(at.getTime()) ? `${formatTrialWhen(at, 'ar')} (بتوقيت الرياض)` : 'سنؤكد الموعد معكم قريباً';
  const greeting = input.parentName?.trim() ? `السلام عليكم ${input.parentName.trim()}،` : 'السلام عليكم،';
  const link = input.meetUrl?.trim();
  return [
    greeting,
    `نذكّركم بحصة ${input.childName.trim()} التجريبية المجانية في FunAdemy:`,
    `• البرنامج: ${input.programName.trim()}`,
    `• الموعد: ${when}`,
    link
      ? `• الحصة ${ONLINE_PLACE.ar}، ورابط الدخول:\n${link}`
      : `• الحصة ${ONLINE_PLACE.ar}، وسنرسل لكم رابط الدخول قبل الموعد.`,
    'نرجو الدخول قبل الموعد بخمس دقائق من مكان هادئ. بانتظاركم!',
  ].join('\n');
}

/** wa.me link to the parent with the prefilled trial message; null without a usable phone. */
export function trialWhatsAppUrl(phone: string | null | undefined, input: TrialMessageInput): string | null {
  const digits = whatsappPhone(phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(trialWhatsAppMessage(input))}` : null;
}
