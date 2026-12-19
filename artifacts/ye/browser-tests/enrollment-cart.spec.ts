import { expect, test, type Page } from '@playwright/test';
import { enrollDict } from '../src/app/(ar)/enroll/dict';

async function openCart(page: Page, lang: 'ar' | 'en', {
  firstFailure, failRemoval,
}: { firstFailure?: 'rejected' | 'disconnected'; failRemoval?: 'http' | 'network' } = {}) {
  await page.addInitScript(() => localStorage.setItem('fa_consent', 'denied'));
  const students = [
    { id: 200, firstName: 'AlexandriaLongNameForWrapping', birthYear: 2017 },
    { id: 201, firstName: 'First child', birthYear: 2018 },
  ];
  const runs = [1, 2].map(id => ({
    id, weekday: 1, time: '17:00', format: 'online', monthlyPriceSar: 300, kitFeeSar: 0,
    seatsLeft: 3, titleAr: 'المجموعة المسائية', titleEn: 'Evening group',
    program: { nameEn: `Robotics ${id}`, ageMin: 4, ageMax: 18, color: '#2160dc' },
  }));
  const cartItem = (courseRunId: number, student = students[1]) => ({
    studentId: student.id, studentName: student.firstName, courseRunId, programNameEn: `Robotics ${courseRunId}`,
    weekday: 1, time: '17:00', totalSar: 300, kitSar: 0, discountPct: 0,
  });
  const items = [cartItem(1, firstFailure ? students[0] : students[1])];
  if (failRemoval) items.push(cartItem(1, students[0]));
  let removals = 0;
  let attempts = 0;
  await page.route('**/svc/account/me', r => r.fulfill({ json: { students } }));
  await page.route('**/svc/enroll/runs', r => r.fulfill({ json: { runs } }));
  await page.route('**/svc/tabby-test', r => r.fulfill({ json: null }));
  await page.route('**/svc/pay/config', r => r.fulfill({ json: { moyasar: false, tamara: false } }));
  await page.route('**/svc/enroll/cart*', r => {
    if (r.request().method() === 'POST') {
      expect(r.request().postDataJSON()).toMatchObject({ studentId: 201, courseRunId: 2 });
      attempts++;
      if (firstFailure && attempts === 1) {
        if (firstFailure === 'disconnected') return r.abort('internetdisconnected');
        return r.fulfill({ status: 409, json: { error: 'run_full' } });
      }
      items.push(cartItem(2));
    }
    if (r.request().method() === 'DELETE') {
      const params = new URL(r.request().url()).searchParams;
      expect(params.get('studentId')).toBe(failRemoval ? '200' : '201');
      expect(params.get('courseRunId')).toBe('1');
      if (++removals === 1 && failRemoval) {
        return failRemoval === 'network' ? r.abort('failed') : r.fulfill({ status: 503, body: 'Unavailable' });
      }
      const index = items.findIndex(item => item.studentId === Number(params.get('studentId'))
        && item.courseRunId === Number(params.get('courseRunId')));
      expect(index).toBeGreaterThanOrEqual(0);
      items.splice(index, 1);
    }
    const totalSar = items.length * 300;
    return r.fulfill({ json: { items, subtotalSar: totalSar, totalSar, discountSar: 0, kitSar: 0, needsDelivery: false } });
  });
  await page.route('**/svc/enroll/checkout', r => r.fulfill({ json: { simulated: true, reference: 'TEST', items } }));
  await page.goto(lang === 'ar' ? '/enroll' : '/en/enroll');
  return () => attempts;
}

for (const lang of ['ar', 'en'] as const) {
  const d = enrollDict[lang];
  test(`${lang}: adding a class returns focus to child selection and Tab reaches the first child`, async ({ page }) => {
    await openCart(page, lang);
    const children = page.getByRole('group', { name: d.chooseChild }).getByRole('button');
    await children.last().press('Enter');
    const add = page.getByRole('button', { name: d.addToCart, exact: true });
    await add.press('Enter');
    await expect(page.locator('.enr-cart-line')).toHaveCount(2);
    await expect(add).toHaveCount(0);
    await expect(children.last()).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('heading', { name: d.chooseChild })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(children.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(children.first()).toHaveAttribute('aria-pressed', 'true');
  });

  for (const failRemoval of ['http', 'network'] as const) {
    test(`${lang}: ${failRemoval} removal failure preserves totals and retry removes only the selected sibling`, async ({ page }) => {
      await openCart(page, lang, { failRemoval });
      const lines = page.locator('.enr-cart-line');
      const totals = page.locator('.enr-totals');
      const target = lines.filter({ hasText: 'AlexandriaLongNameForWrapping' });
      const remove = target.getByRole('button', { name: d.remove });
      const error = page.locator('.enr-cart').getByRole('alert').filter({ hasText: d.removeFailed });
      await expect(lines).toHaveCount(2);
      await expect(lines.first()).toContainText('First child');
      const original = await lines.allTextContents();
      const originalTotals = (await totals.textContent())!;

      await remove.click();
      await expect(error).toBeVisible();
      await expect(lines).toHaveText(original);
      await expect(totals).toHaveText(originalTotals);
      await expect(remove).toBeEnabled();

      await remove.click();
      await expect(lines).toHaveText([original[0]]);
      await expect(target).toHaveCount(0);
      await expect(error).toBeHidden();
      await expect(totals.locator('.grand')).toContainText(lang === 'ar' ? '٣٠٠' : '300');
    });
  }

  for (const failure of ['rejected', 'disconnected'] as const) {
    test(`${lang}: ${failure} add preserves the selected child and sibling’s cart item for one retry`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const attempts = await openCart(page, lang, { firstFailure: failure });
      const child = page.locator('.enr-kids').getByRole('button', { name: /First child/ });
      const add = page.locator('.enr-run').filter({ hasText: 'Robotics 2' })
        .getByRole('button', { name: d.addToCart, exact: true });
      const lines = page.locator('.enr-cart-line');
      await expect(lines).toContainText('Robotics 1');
      await expect(lines).toContainText('AlexandriaLongNameForWrapping');
      const original = (await lines.textContent())!;
      await child.click();
      await add.click();

      const error = page.getByRole('alert').filter({ hasText: failure === 'disconnected' ? d.errors.generic : d.errors.run_full });
      await expect(error).toBeVisible();
      await expect(child).toHaveAttribute('aria-pressed', 'true');
      await expect(lines).toHaveText([original]);
      await expect(add).toBeEnabled();
      expect(attempts()).toBe(1);

      await add.click();
      await expect(lines).toHaveCount(2);
      for (const [index, child] of ['AlexandriaLongNameForWrapping', 'First child'].entries()) {
        const name = lang === 'ar'
          ? `إزالة تسجيل ${child} في Robotics ${index + 1}، الاثنين الساعة 17:00`
          : `Remove ${child} from Robotics ${index + 1}, Monday at 17:00`;
        await expect(lines.nth(index).getByRole('button', { name, exact: true })).toHaveText(d.remove);
      }
      await expect(error).toBeHidden();
      await expect(lines.first()).toHaveText(original);
      await expect(lines.last()).toContainText('First child');
      await expect(lines.last()).toContainText('Robotics 2');
      expect(attempts()).toBe(2);
    });
  }

  for (const [width, height] of [[390, 844], [320, 700]]) {
    test(`${lang} ${width}px: chat leaves class selection, removal and simulated checkout clear`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openCart(page, lang);
      const launcher = page.getByTestId('button-open-chat');
      const remove = page.getByRole('button', { name: d.remove });
      await expect(remove).toHaveCount(1);
      await expect(launcher).toBeVisible();
      await page.locator('.enr-kids').getByRole('button', { name: /First child/ }).click();
      const add = page.getByRole('button', { name: d.addToCart, exact: true });
      const saved = page.getByRole('button', { name: d.inCart, exact: true });
      await expect(saved).toHaveCount(1);
      await expect(saved).toBeDisabled();
      await expect(add).toHaveCount(1);
      await expect(add).toBeEnabled();
      await add.scrollIntoViewIfNeeded();
      // Disjoint horizontal spans guarantee clearance at every scroll offset.
      const chat = (await launcher.boundingBox())!;
      const controls = page.locator('.enr-grid button');
      for (const button of await controls.all()) {
        const rect = (await button.boundingBox())!;
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(width);
        expect(rect.x + rect.width <= chat.x || rect.x >= chat.x + chat.width).toBe(true);
      }
      await add.click();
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
