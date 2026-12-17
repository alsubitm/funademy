import { prisma } from '@/lib/db';
import { clearSiteSettingsCache, updateSiteSettings } from '@/lib/site-settings';

/**
 * Trial times are shared by every programme and, by default, hold ONE family
 * (owner setting `trial.familiesPerTime`). DB-backed trial tests therefore
 * start from an empty future trial calendar and the default setting.
 */
export async function resetTrialCalendar(): Promise<void> {
  await prisma.booking.deleteMany({ where: { trialStartsAt: { gt: new Date() }, conversionItem: { is: null } } });
  await prisma.siteSetting.deleteMany({ where: { key: 'trial.familiesPerTime' } });
  clearSiteSettingsCache();
}

/** Lets `n` families share one trial time (owner panel setting). */
export async function setFamiliesPerTrialTime(n: number): Promise<void> {
  const result = await updateSiteSettings({ 'trial.familiesPerTime': n }, 'test');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  clearSiteSettingsCache();
}
