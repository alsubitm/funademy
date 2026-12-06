/**
 * Defaults for the admin "new group" form. January 2027 is online only
 * (Google Meet), 8 seats per group, no venue (owner decisions, Dec 2026).
 */
export const NEW_RUN_DEFAULTS = {
  format: 'online',
  capacity: '8',
  location: '',
  time: '17:00',
  monthlyPriceSar: '1380',
  /** One-time kit fee for online groups: 570 SAR incl. VAT and SMSA delivery. */
  kitFeeSar: '570',
  meetingUrlPlaceholder: 'https://meet.google.com/abc-defg-hij',
} as const;

/** The location field only applies to in-person groups. */
export function showsLocationField(format: string): boolean {
  return format === 'in_person';
}
