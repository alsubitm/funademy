/**
 * Staff WhatsApp follow-up for renewals (click-to-chat, nothing is sent by the
 * server): the admin «التجديدات» list and the family profile open wa.me with
 * this Arabic message prefilled. Pure: safe in client components.
 */
import { whatsappPhone } from './whatsapp';
import { formatTrialDate } from './trial-when';
import { arabicDigits } from './constants';
import { graceEndsAt, seatReleaseAt, type RenewalPhase } from './billing';

export type RenewalMessageInput = {
  parentName?: string | null;
  childName: string;
  /** Group label with programme, day and time, e.g. «Bricks Challenge · الأحد 17:00». */
  groupLabel: string;
  amountSar: number;
  paidThrough: Date | string;
  phase: RenewalPhase;
  seatReleased?: boolean;
  /** Absolute link to the parent portal, e.g. https://funademy.io/portal */
  portalUrl: string;
};

export function renewalWhatsAppMessage(input: RenewalMessageInput): string {
  const paidThrough = new Date(input.paidThrough);
  const day = (d: Date) => formatTrialDate(d, 'ar');
  const child = input.childName.trim();
  const greeting = input.parentName?.trim() ? `السلام عليكم ${input.parentName.trim()}،` : 'السلام عليكم،';
  const status = input.phase === 'paused'
    ? input.seatReleased
      ? `• الاشتراك موقوف منذ ${day(graceEndsAt(paidThrough))}. يمكن إعادة التفعيل بالتجديد حسب توفر المقاعد في المجموعة.`
      : `• الاشتراك موقوف منذ ${day(graceEndsAt(paidThrough))}، ونحتفظ بمقعد ${child} حتى ${day(seatReleaseAt(paidThrough))}.`
    : input.phase === 'grace'
      ? `• انتهى الاشتراك يوم ${day(paidThrough)}، وتستمر الحصص حتى ${day(graceEndsAt(paidThrough))} ثم يتوقف الاشتراك مؤقتاً.`
      : `• ينتهي الاشتراك الحالي يوم ${day(paidThrough)}.`;
  return [
    greeting,
    input.phase === 'paused'
      ? `نودّ تذكيركم بتجديد اشتراك ${child} في FunAdemy لإعادة تفعيله:`
      : `نذكّركم بتجديد اشتراك ${child} الشهري في FunAdemy:`,
    `• المجموعة: ${input.groupLabel.trim()}`,
    `• المبلغ: ${arabicDigits(input.amountSar)} ريال (شامل الضريبة)`,
    status,
    `للدفع من بوابة أولياء الأمور:\n${input.portalUrl}`,
    'شكراً لكم، ويسعدنا استمرار رحلة التعلّم معكم!',
  ].join('\n');
}

/** wa.me link to the parent with the renewal message; null without a usable phone. */
export function renewalWhatsAppUrl(phone: string | null | undefined, input: RenewalMessageInput): string | null {
  const digits = whatsappPhone(phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(renewalWhatsAppMessage(input))}` : null;
}
