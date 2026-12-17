import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { EnrollFlow } from '@/components/enroll/EnrollFlow';

vi.mock('@/components/TabbyPreview', () => ({ TabbyPreview: () => null }));

it.each([
  ['en', 'Add to cart', 'Already in cart', 'Full'],
  ['ar', 'أضف إلى السلة', 'مضاف إلى السلة', 'مكتمل'],
] as const)('shows the cart state for the selected child and class (%s)', async (lang, add, added, full) => {
  const { window, document } = parseHTML('<html><body><div></div></body></html>');
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.querySelector('div')!);
  const students = [1, 2].map(id => ({ id, firstName: `Child ${id}`, birthYear: new Date().getFullYear() - 8 }));
  const runs = [3, 0].map((seatsLeft, index) => ({
    id: index + 10, seatsLeft, program: { ageMin: 6, ageMax: 10, nameEn: 'Robotics' },
    format: 'online', monthlyPriceSar: 100, weekday: 1, time: '12:00',
  }));
  const cart = { items: [] as object[], subtotalSar: 0, discountSar: 0, totalSar: 0, kitSar: 0 };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      cart.items = [{ ...JSON.parse(String(init.body)), totalSar: 100, studentName: 'Child 1', weekday: 1 }];
    }
    if (init.method === 'DELETE' && url === '/svc/enroll/cart?studentId=1&courseRunId=10') cart.items = [];
    return Response.json(url.endsWith('/me') ? { students } : url.endsWith('/runs') ? { runs } : url.endsWith('/config') ? {} : cart);
  });
  const click = async (selector: string, index = 0) => {
    await act(async () => { document.querySelectorAll<HTMLButtonElement>(selector)[index].click(); });
  };
  const check = (label: string, disabled: boolean) => {
    const buttons = document.querySelectorAll<HTMLButtonElement>('.r-actions button');
    expect([...buttons].map(b => [b.textContent, b.disabled])).toEqual([[label, disabled], [full, true]]);
  };
  try {
    await act(async () => { root.render(createElement(EnrollFlow, { lang })); });
    await click('.enr-kid');
    check(add, false);
    await click('.r-actions button');
    await click('.enr-kid');
    check(added, true);
    await click('.enr-kid', 1);
    check(add, false);
    await click('.enr-kid');
    check(added, true);
    await click('.enr-cart-line button');
    check(add, false);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
