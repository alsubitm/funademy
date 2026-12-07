import { test, expect } from '@playwright/test';
import { enrollDict } from '../src/app/(ar)/enroll/dict';

// Deterministic API fixtures; no real family sessions or provider requests.
for (const lang of ['ar', 'en'] as const) {
  const prefix = lang === 'ar' ? '' : '/en';

  test(`${lang}: campaign bricks expose expansion and stable message relationships`, async ({ page }) => {
    await page.route('**/svc/account/me', route => route.fulfill({ status: 401, json: {} }));
    await page.route('**/svc/bricks', route => route.fulfill({ json: { wall: [
      { id: 101, authorName: 'First author', color: '#FFCA17', message: 'First message' },
      { id: 102, authorName: 'Second author', color: '#1C54CB', message: 'Second message' },
    ] } }));
    await page.goto(`${prefix}/watanona`);
    const wall = page.locator('#wall');
    const first = wall.getByRole('button', { name: 'First author', exact: true });
    const second = wall.getByRole('button', { name: 'Second author', exact: true });
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(second).toHaveAttribute('aria-expanded', 'false');
    const firstId = await first.getAttribute('aria-controls');
    const secondId = await second.getAttribute('aria-controls');
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);
    // Attribute selectors handle React useId's punctuation without CSS escaping.
    const firstMessage = wall.locator(`[id="${firstId}"]`);
    const secondMessage = wall.locator(`[id="${secondId}"]`);
    await expect(firstMessage).toHaveCount(1);
    await expect(secondMessage).toHaveCount(1);
    await expect(firstMessage).toBeHidden();
    await expect(secondMessage).toBeHidden();
    await first.focus();
    await first.press('Enter');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(firstMessage).toBeVisible();
    await expect(firstMessage).toContainText('First author');
    await expect(firstMessage).toContainText('First message');
    await second.click();
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(firstMessage).toBeHidden();
    await expect(second).toHaveAttribute('aria-expanded', 'true');
    await expect(secondMessage).toBeVisible();
    await expect(secondMessage).toContainText('Second author');
    await expect(secondMessage).toContainText('Second message');
    await second.press('Space');
    await expect(second).toHaveAttribute('aria-expanded', 'false');
    await expect(secondMessage).toBeHidden();
    await expect(first).toHaveAttribute('aria-controls', firstId!);
    await expect(second).toHaveAttribute('aria-controls', secondId!);
  });

  for (const childCount of [1, 2]) {
    test(`${lang}: enrollment announces ${childCount === 1 ? 'automatic' : 'changed'} child selection`, async ({ page }) => {
      const students = [
        { id: 201, firstName: 'First child', birthYear: 2018 },
        { id: 202, firstName: 'Second child', birthYear: 2017 },
      ].slice(0, childCount);
      await page.route('**/svc/account/me', route => route.fulfill({ json: { students } }));
      await page.route('**/svc/enroll/runs', route => route.fulfill({ json: { runs: [] } }));
      await page.route('**/svc/pay/config', route => route.fulfill({ json: { moyasar: false, tamara: false } }));
      await page.route('**/svc/enroll/cart', route => route.fulfill({ json: {
        items: [], subtotalSar: 0, discountSar: 0, totalSar: 0, kitSar: 0, needsDelivery: false,
      } }));
      await page.goto(`${prefix}/enroll`);
      const group = page.getByRole('group', { name: enrollDict[lang].chooseChild, exact: true });
      const first = group.getByRole('button', { name: /First child/ });
      await expect(first).toHaveAttribute('aria-pressed', String(childCount === 1));
      if (childCount === 1) return;
      const second = group.getByRole('button', { name: /Second child/ });
      await expect(second).toHaveAttribute('aria-pressed', 'false');
      await first.focus();
      await first.press('Enter');
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      await expect(second).toHaveAttribute('aria-pressed', 'false');
      await second.click();
      await expect(first).toHaveAttribute('aria-pressed', 'false');
      await expect(second).toHaveAttribute('aria-pressed', 'true');
      await expect(group.getByRole('button', { pressed: true })).toHaveCount(1);
      await second.press('Space');
      await expect(second).toHaveAttribute('aria-pressed', 'true');
    });
  }
}
