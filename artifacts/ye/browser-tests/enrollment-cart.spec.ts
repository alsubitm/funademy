import { expect, test } from '@playwright/test';
import { enrollDict } from '../src/app/(ar)/enroll/dict';

for (const lang of ['ar', 'en'] as const) {
  for (const [width, height] of [[390, 844], [320, 700]]) {
    test(`${lang} ${width}px: chat leaves class selection, removal and simulated checkout clear`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => localStorage.setItem('fa_consent', 'denied'));
      const d = enrollDict[lang];
      const students = [
        { id: 200, firstName: 'AlexandriaLongNameForWrapping', birthYear: 2017 },
        { id: 201, firstName: 'First child', birthYear: 2018 },
      ];
      const runs = [1, 2].map(id => ({
        id, weekday: 1, time: '17:00', format: 'online', monthlyPriceSar: 300, kitFeeSar: 0,
        seatsLeft: 3, titleAr: 'المجموعة المسائية', titleEn: 'Evening group',
        program: { nameEn: `Robotics ${id}`, ageMin: 4, ageMax: 18, color: '#2160dc' },
      }));
      const cartItem = (courseRunId: number) => ({
        studentId: 201, studentName: 'First child', courseRunId, programNameEn: `Robotics ${courseRunId}`,
        weekday: 1, time: '17:00', totalSar: 300, kitSar: 0, discountPct: 0,
      });
      const items = [cartItem(1)];
      await page.route('**/svc/account/me', r => r.fulfill({ json: { students } }));
      await page.route('**/svc/enroll/runs', r => r.fulfill({ json: { runs } }));
      await page.route('**/svc/tabby-test', r => r.fulfill({ json: null }));
      await page.route('**/svc/pay/config', r => r.fulfill({ json: { moyasar: false, tamara: false } }));
      await page.route('**/svc/enroll/cart*', r => {
        if (r.request().method() === 'POST') {
          expect(r.request().postDataJSON()).toMatchObject({ studentId: 201, courseRunId: 2 });
          items.push(cartItem(2));
        }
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
      await expect(remove).toHaveCount(1);
      await expect(launcher).toBeVisible();
      await page.getByRole('button', { name: /First child/ }).click();
      const add = page.getByRole('button', { name: d.addToCart, exact: true });
      await expect(add).toHaveCount(2);
      await expect(add.first()).toBeDisabled();
      await add.last().scrollIntoViewIfNeeded();
      // Disjoint horizontal spans guarantee clearance at every scroll offset.
      const chat = (await launcher.boundingBox())!;
      const controls = page.locator('.enr-grid button');
      for (const button of await controls.all()) {
        const rect = (await button.boundingBox())!;
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(width);
        expect(rect.x + rect.width <= chat.x || rect.x >= chat.x + chat.width).toBe(true);
      }
      await add.last().click();
      await expect(remove).toHaveCount(2);
      await expect(page.locator('.enr-cart-line').last()).toContainText('First child');
      await expect(page.locator('.enr-cart-line').last()).toContainText('Robotics 2');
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
