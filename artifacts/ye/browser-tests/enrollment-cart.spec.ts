import { expect, test } from '@playwright/test';
import { enrollDict } from '../src/app/(ar)/enroll/dict';

for (const lang of ['ar', 'en'] as const) {
  for (const [width, height] of [[390, 844], [320, 700]]) {
    test(`${lang} ${width}px: chat leaves removal and simulated checkout clear`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => localStorage.setItem('fa_consent', 'denied'));
      const d = enrollDict[lang];
      const students = [{ id: 201, firstName: 'First child', birthYear: 2018 }];
      const items = [1, 2].map(courseRunId => ({
        studentId: 201, studentName: 'First child', courseRunId, programNameEn: `Robotics ${courseRunId}`,
        weekday: 1, time: '17:00', totalSar: 300, kitSar: 0, discountPct: 0,
      }));
      await page.route('**/svc/account/me', r => r.fulfill({ json: { students } }));
      await page.route('**/svc/enroll/runs', r => r.fulfill({ json: { runs: [] } }));
      await page.route('**/svc/tabby-test', r => r.fulfill({ json: null }));
      await page.route('**/svc/pay/config', r => r.fulfill({ json: { moyasar: false, tamara: false } }));
      await page.route('**/svc/enroll/cart*', r => {
        if (r.request().method() === 'DELETE') {
          const id = new URL(r.request().url()).searchParams.get('courseRunId');
          expect(id).toBe('1');
          items.shift();
        }
        const totalSar = items.length * 300;
        return r.fulfill({ json: { items, subtotalSar: totalSar, totalSar, discountSar: 0, kitSar: 0, needsDelivery: false } });
      });
      await page.route('**/svc/enroll/checkout', r => r.fulfill({ json: { simulated: true, reference: 'TEST', items } }));
      await page.goto(lang === 'ar' ? '/enroll' : '/en/enroll');
      const launcher = page.getByTestId('button-open-chat');
      const remove = page.getByRole('button', { name: d.remove, exact: true });
      await expect(remove).toHaveCount(2);
      await expect(launcher).toBeVisible();
      // Disjoint horizontal spans guarantee clearance at every scroll offset.
      const chat = (await launcher.boundingBox())!;
      const controls = page.locator('.enr-grid .enr-box:last-child button');
      for (const button of await controls.all()) {
        const rect = (await button.boundingBox())!;
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(width);
        expect(rect.x + rect.width <= chat.x || rect.x >= chat.x + chat.width).toBe(true);
      }
      await remove.first().click();
      await expect(remove).toHaveCount(1);
      await expect(page.locator('.enr-cart-line')).toContainText('Robotics 2');
      const tamara = page.getByRole('button', { name: d.providers.tamara });
      await tamara.click();
      await expect(tamara).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: d.payNow, exact: true }).click();
      await expect(page.getByRole('heading', { name: d.doneTitle })).toBeVisible();
    });
  }
}
