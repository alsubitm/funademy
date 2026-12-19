import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { EnrollFlow } from '@/components/enroll/EnrollFlow';

vi.mock('@/components/TabbyPreview', () => ({ TabbyPreview: () => null }));

async function createTestRoot(search = '') {
  const { window, document } = parseHTML('<html><body><div></div></body></html>');
  vi.stubGlobal('location', { search });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // React detects input event support when the client module first loads.
  Object.assign(document, { oninput: null });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.querySelector('div')!);
  return { document, root };
}

async function renderEnrollment(lang: 'en' | 'ar', full: string, savedFullRunId?: 10 | 11, search = '') {
  const { document, root } = await createTestRoot(search);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
  const students = [1, 2].map(id => ({ id, firstName: `Child ${id}`, birthYear: new Date().getFullYear() - 8 }));
  const runs = [savedFullRunId === 10 ? 0 : 3, 0].map((seatsLeft, index) => ({
    id: index + 10, seatsLeft, program: { ageMin: 6, ageMax: 10, nameEn: 'Robotics' },
    format: 'online', monthlyPriceSar: 100, weekday: 1, time: index === 0 ? '12:00' : '15:00',
  }));
  const savedItem = { studentId: 1, courseRunId: savedFullRunId, totalSar: 100, studentName: 'Child 1', weekday: 1 };
  const cart = { items: savedFullRunId ? [savedItem] : [], subtotalSar: 0, discountSar: 0, totalSar: 0, kitSar: 0 };
  const posts: { studentId: number; courseRunId: number }[] = [];
  let rejectNextAdd = false;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/svc/enroll/cart' && init.method === 'POST') {
      const item = JSON.parse(String(init.body));
      posts.push(item);
      if (rejectNextAdd) {
        rejectNextAdd = false;
        return Response.json({ error: 'generic' }, { status: 503 });
      }
      cart.items.push({ ...item, totalSar: 100, studentName: `Child ${item.studentId}`, weekday: 1 });
    }
    if (init.method === 'DELETE' && url === '/svc/enroll/cart?studentId=1&courseRunId=10') cart.items = [];
    cart.totalSar = cart.subtotalSar = cart.items.length * 100;
    return Response.json(url.endsWith('/me') ? { students } : url.endsWith('/runs') ? { runs } : url.endsWith('/config') ? {} : cart);
  });
  const click = async (selector: string, index = 0) => {
    await act(async () => { document.querySelectorAll<HTMLButtonElement>(selector)[index].click(); });
  };
  const check = (label: string, disabled: boolean) => {
    const buttons = document.querySelectorAll<HTMLButtonElement>('.r-actions button');
    expect([...buttons].map(b => [b.textContent, b.disabled])).toEqual([[label, disabled], [full, true]]);
  };
  await act(async () => { root.render(createElement(EnrollFlow, { lang })); });
  await click('.enr-kid');
  const revisit = async (childIndex = 0) => {
    await act(async () => { root.render(createElement(EnrollFlow, { lang, key: 'return' })); });
    await click('.enr-kid', childIndex);
  };
  return { click, check, document, runs, cart, revisit, posts, failNextAdd: () => { rejectNextAdd = true; } };
}

it.each([
  [2, 'تبقّى مقعدان'],
  [3, '٣ مقاعد متبقية'],
  [10, '١٠ مقاعد متبقية'],
  [11, '١١ مقعداً متبقياً'],
] as const)('shows the Arabic label for %i remaining seats', async (count, label) => {
  const { runs, revisit, document } = await renderEnrollment('ar', 'مكتمل');
  runs[0].seatsLeft = count;
  await revisit();
  expect(document.querySelector('.enr-run .r-seats')?.textContent).toBe(label);
});

describe.each([
  ['en', 'Add to cart', 'Already in cart', 'Full'],
  ['ar', 'أضف إلى السلة', 'مضاف إلى السلة', 'مكتمل'],
] as const)('cart labels (%s)', (lang, add, added, full) => {
  it('announces totals only after successful cart changes', async () => {
    const { click, document, cart, revisit } = await renderEnrollment(lang, full);
    const saved = { studentId: 2, courseRunId: 12, studentName: 'Child 2', weekday: 1, totalSar: 100 };
    Object.assign(cart, { items: [saved], subtotalSar: 100, totalSar: 100 });
    await revisit();
    const status = document.querySelector('.enr-cart [role="status"][aria-live="polite"][aria-atomic="true"]')!;
    expect(status.textContent).toBe('');
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    const failure = () => Response.json({ error: 'generic' }, { status: 409 });
    request.mockResolvedValueOnce(failure());
    await click('.r-actions button');
    expect(status.textContent).toBe('');
    const addedItem = { studentId: 1, courseRunId: 10, studentName: 'Child 1', weekday: 1, totalSar: 90, discountPct: 10 };
    request.mockResolvedValueOnce(Response.json({ ...cart, items: [addedItem, saved], subtotalSar: 200, discountSar: 10, totalSar: 190 }));
    await click('.r-actions button');
    const discounted = lang === 'ar' ? 'تم تحديث السلة. عدد الحصص: ٢. الإجمالي الشهري: ١٩٠ ريال. خصم الأشقاء ١٠٪: ١٠ ريال.' : 'Cart updated. Classes: 2. Monthly total: 190 SAR. 10% sibling discount: 10 SAR.';
    expect(status.textContent).toBe(discounted);
    request.mockResolvedValueOnce(failure());
    await click('.enr-cart-line button');
    expect(status.textContent).toBe(discounted);
    request.mockResolvedValueOnce(Response.json(cart));
    await click('.enr-cart-line button');
    expect(status.textContent).toBe(lang === 'ar' ? 'تم تحديث السلة. عدد الحصص: ١. الإجمالي الشهري: ١٠٠ ريال.' : 'Cart updated. Classes: 1. Monthly total: 100 SAR.');
  });

  it('announces the displayed first payment as kit fees and sibling discounts change on removal', async () => {
    const { document, click } = await renderEnrollment(lang, full);
    const items = [1, 2, 3].map(studentId => ({
      studentId, studentName: `Child ${studentId}`, courseRunId: 10, weekday: 1,
      programNameEn: 'Robotics', time: '12:00', baseSar: 100, kitSar: 40,
      discountPct: studentId === 1 ? 0 : 10, totalSar: studentId === 1 ? 140 : 130,
    }));
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ items, subtotalSar: 420, kitSar: 120, discountSar: 20, totalSar: 400 }))
      .mockResolvedValueOnce(Response.json({ items: items.slice(0, 2), subtotalSar: 280, kitSar: 80, discountSar: 10, totalSar: 270 }))
      .mockResolvedValueOnce(Response.json({ items: items.slice(0, 1), subtotalSar: 140, kitSar: 40, discountSar: 0, totalSar: 140 }));
    vi.stubGlobal('fetch', request);
    const status = document.querySelector('.enr-cart [role="status"]')!;
    const checkTotal = (count: string, amount: string, discount = '') => {
      const [label, displayed] = document.querySelectorAll('.enr-totals .grand span');
      expect(label.textContent).toBe(lang === 'ar' ? 'إجمالي الدفعة الأولى (يشمل الطقم)' : 'First payment total (includes kit)');
      expect(displayed.textContent).toBe(amount);
      const update = lang === 'ar' ? `تم تحديث السلة. عدد الحصص: ${count}.` : `Cart updated. Classes: ${count}.`;
      expect(status.textContent).toBe(`${update} ${label.textContent}: ${displayed.textContent}.${discount}`);
    };

    await click('.r-actions button');
    if (lang === 'ar') checkTotal('٣', '٤٠٠ ريال', ' خصم الأشقاء ١٠٪: ٢٠ ريال.');
    else checkTotal('3', '400 SAR', ' 10% sibling discount: 20 SAR.');
    await click('.enr-cart-line button', 2);
    if (lang === 'ar') checkTotal('٢', '٢٧٠ ريال', ' خصم الأشقاء ١٠٪: ١٠ ريال.');
    else checkTotal('2', '270 SAR', ' 10% sibling discount: 10 SAR.');
    await click('.enr-cart-line button', 1);
    if (lang === 'ar') checkTotal('١', '١٤٠ ريال');
    else checkTotal('1', '140 SAR');
  });

  it('preserves delivery on failed kit removal and omits delivery from checkout only after a successful retry', async () => {
    const { document, click, cart, revisit } = await renderEnrollment(lang, full);
    const saved = {
      studentId: 1, studentName: 'Child 1', courseRunId: 11 as const, weekday: 1, time: '15:00',
      programNameEn: 'Coding', baseSar: 100, discountPct: 0, kitSar: 0, totalSar: 100,
    };
    cart.items = [saved];
    await revisit();
    const kit = { ...saved, courseRunId: 10, weekday: 1, time: '12:00', programNameEn: 'Robotics', kitSar: 40, totalSar: 140 };
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ ...cart, items: [saved, kit], subtotalSar: 240, kitSar: 40, totalSar: 240, needsDelivery: true }))
      .mockResolvedValueOnce(Response.json({ error: 'generic' }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ...cart, needsDelivery: false }))
      .mockResolvedValueOnce(Response.json({ error: 'generic' }, { status: 503 }));
    vi.stubGlobal('fetch', request);
    const status = document.querySelector('.enr-cart [role="status"]')!;
    const summary = () => [...document.querySelectorAll('.enr-totals .grand span')].map(span => span.textContent);

    await click('.r-actions button');
    expect(summary()).toEqual(lang === 'ar'
      ? ['إجمالي الدفعة الأولى (يشمل الطقم)', '٢٤٠ ريال'] : ['First payment total (includes kit)', '240 SAR']);
    expect(status.textContent).toBe(lang === 'ar'
      ? 'تم تحديث السلة. عدد الحصص: ٢. إجمالي الدفعة الأولى (يشمل الطقم): ٢٤٠ ريال.'
      : 'Cart updated. Classes: 2. First payment total (includes kit): 240 SAR.');
    const firstPayment = summary();
    const announcement = status.textContent;
    const address = {
      recipientName: 'Test Parent', city: 'Riyadh', district: 'Test District', addressLine: '123 Test Street',
    };
    const deliveryField = (field: string) => document.querySelector<HTMLInputElement>(`.enr-delivery #delivery-${field}`)!;
    for (const [field, value] of Object.entries(address)) {
      const input = deliveryField(field);
      // Linkedom omits the default text type; bypass React's value tracker like native typing.
      input.type = 'text';
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
      expect(input.value).toBe(value);
    }

    await click('.enr-cart-line button', 1);
    expect(request).toHaveBeenLastCalledWith('/svc/enroll/cart?studentId=1&courseRunId=10', expect.objectContaining({ method: 'DELETE' }));
    expect(document.querySelector('.enr-cart [role="alert"]')?.textContent).toBe(lang === 'ar'
      ? 'تعذّرت إزالة الحصة من السلة. حاول مرة أخرى.'
      : 'We couldn’t remove this class from your cart. Please try again.');
    expect(document.querySelectorAll('.enr-cart-line')).toHaveLength(2);
    for (const [field, value] of Object.entries(address)) expect(deliveryField(field).value).toBe(value);
    expect(summary()).toEqual(firstPayment);
    expect(document.querySelector('.enr-cart [role="status"]')?.textContent).toBe(announcement);

    await click('.enr-cart-line button', 1);
    expect(request).toHaveBeenLastCalledWith('/svc/enroll/cart?studentId=1&courseRunId=10', expect.objectContaining({ method: 'DELETE' }));
    expect(document.querySelector('.enr-cart [role="alert"]')).toBeNull();
    expect(document.querySelectorAll('.enr-cart-line')).toHaveLength(1);
    expect(document.querySelector('.enr-cart-line')?.textContent).toContain('15:00');
    expect(summary()).toEqual(lang === 'ar' ? ['الإجمالي الشهري', '١٠٠ ريال'] : ['Monthly total', '100 SAR']);
    expect(status.textContent).toBe(lang === 'ar'
      ? 'تم تحديث السلة. عدد الحصص: ١. الإجمالي الشهري: ١٠٠ ريال.'
      : 'Cart updated. Classes: 1. Monthly total: 100 SAR.');
    expect(document.querySelector('.enr-delivery')).toBeNull();

    await click('.enr-pay-opts + button.acct-btn');
    expect(request).toHaveBeenLastCalledWith('/svc/enroll/checkout', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(request.mock.lastCall![1].body)).toEqual({ provider: 'moyasar_mada', lang });
  });


  it('announces successful changes in the same polite region, not the saved cart', async () => {
    const { document, click } = await renderEnrollment(lang, full, 10);
    const status = document.querySelector<HTMLElement>('.enr-cart [role="status"]')!;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('aria-atomic')).toBe('true');
    expect(status.textContent).toBe('');
    const focus = vi.spyOn(status, 'focus');
    await click('.enr-cart-line button');
    expect(status.textContent).toBe(lang === 'ar' ? 'تم تحديث السلة. عدد الحصص: ٠. الإجمالي الشهري: ٠ ريال.' : 'Cart updated. Classes: 0. Monthly total: 0 SAR.');
    expect(status.isConnected).toBe(true);
    expect(focus).not.toHaveBeenCalled();
  });

  it('focuses the child heading with the first child next in tab order after adding', async () => {
    const { click, document } = await renderEnrollment(lang, full);
    const heading = document.querySelector<HTMLElement>('.enr-picker h3')!;
    const focus = vi.spyOn(heading, 'focus');
    await click('.r-actions button');
    expect(document.querySelector('.r-actions')).toBeNull();
    expect(focus).toHaveBeenCalledOnce();
    expect(heading.getAttribute('tabindex')).toBe('-1');
    const first = document.querySelector('.enr-kid');
    expect(heading.nextElementSibling?.firstElementChild).toBe(first);
    expect(first?.matches('button:not([disabled]):not([tabindex="-1"])[aria-pressed="false"]')).toBe(true);
  });

  it('shows the cart state for the selected child and class', async () => {
    const { click, check, document } = await renderEnrollment(lang, full);
    const status = document.querySelector('.enr-cart [role="status"]')!;
    expect(status.textContent).toBe('');
    check(add, false);
    await click('.r-actions button');
    expect(status.textContent).toBe(lang === 'ar' ? 'تم تحديث السلة. عدد الحصص: ١. الإجمالي الشهري: ١٠٠ ريال.' : 'Cart updated. Classes: 1. Monthly total: 100 SAR.');
    await click('.enr-kid');
    check(added, true);
    await click('.enr-kid', 1);
    check(add, false);
    await click('.enr-kid');
    check(added, true);
    await click('.enr-cart-line button');
    check(add, false);
  });

  it('shows both cart and full status when a saved class fills before returning', async () => {
    const { click, check, document } = await renderEnrollment(lang, full, 10);
    check(added, true);
    expect(document.querySelector('.enr-run')?.querySelector('.r-seats')?.textContent).toBe(full);

    await click('.enr-cart-line button');
    expect(document.querySelector('.enr-cart-line')).toBeNull();
    check(full, true);
  });

  it('keeps the saved label and seat notice on the second run when preselected first', async () => {
    const { document } = await renderEnrollment(lang, full, 11, '?run=11');
    const cards = [...document.querySelectorAll('.enr-run')];
    expect(cards.map(card => {
      const button = card.querySelector<HTMLButtonElement>('.r-actions button')!;
      return {
        schedule: card.querySelector('.r-meta')?.textContent,
        seats: card.querySelector('.r-seats')?.textContent,
        label: button.textContent,
        disabled: button.disabled,
      };
    })).toEqual([
      { schedule: expect.stringContaining('15:00'), seats: full, label: added, disabled: true },
      { schedule: expect.stringContaining('12:00'), seats: lang === 'ar' ? '٣ مقاعد متبقية' : '3 seats left', label: add, disabled: false },
    ]);
  });

  it('lets a returning family add the previously full second class when one seat opens', async () => {
    const { click, check, document, runs, cart, revisit } = await renderEnrollment(lang, full);
    const secondSeats = () => document.querySelectorAll('.enr-run .r-seats')[1].textContent;
    const secondAction = () => document.querySelectorAll<HTMLButtonElement>('.r-actions button')[1];
    check(add, false);
    expect(document.querySelector('.enr-run .r-seats')?.textContent).toBe(lang === 'ar' ? '٣ مقاعد متبقية' : '3 seats left');
    expect(secondSeats()).toBe(full);

    runs[1].seatsLeft = 1;
    await revisit();
    expect(cart.items).toEqual([]);
    expect(document.querySelector('.enr-cart-line')).toBeNull();
    expect(secondSeats()).toBe(lang === 'ar' ? 'تبقّى مقعد واحد' : '1 seat left');
    expect(secondAction().textContent).toBe(add);
    expect(secondAction().disabled).toBe(false);

    await click('.r-actions button', 1);
    expect(cart.items).toMatchObject([{ studentId: 1, courseRunId: 11 }]);
    expect(document.querySelectorAll('.enr-cart-line')).toHaveLength(1);
    await click('.enr-kid');
    expect(secondAction().textContent).toBe(added);
    expect(secondAction().disabled).toBe(true);
  });

  it('keeps a reopened class retryable for the selected child after a rejected add', async () => {
    const { click, check, document, runs, cart, revisit, posts, failNextAdd } = await renderEnrollment(lang, full);
    const intended = { studentId: 2, courseRunId: 11 };
    const secondAction = () => document.querySelectorAll<HTMLButtonElement>('.r-actions button')[1];
    check(add, false);
    runs[1].seatsLeft = 1;
    await revisit(1);

    failNextAdd();
    await click('.r-actions button', 1);
    expect(posts).toMatchObject([intended]);
    expect(document.querySelector('.enr-picker [role="alert"]')?.textContent).toBe(
      lang === 'ar' ? 'حدث خطأ — حاول مرة أخرى' : 'Something went wrong — try again',
    );
    expect(cart.items).toEqual([]);
    expect(document.querySelector('.enr-cart .acct-empty')).not.toBeNull();
    expect(document.querySelector('.enr-cart-line')).toBeNull();
    expect(secondAction().textContent).toBe(add);
    expect(secondAction().disabled).toBe(false);

    await click('.r-actions button', 1);
    expect(posts).toMatchObject([intended, intended]);
    expect(cart.items).toMatchObject([intended]);
    expect(document.querySelector('.enr-picker [role="alert"]')).toBeNull();
    expect(document.querySelectorAll('.enr-cart-line')).toHaveLength(1);
    expect(document.querySelector('.enr-cart-line .c-kid')?.textContent).toBe('Child 2');
    await click('.enr-kid', 1);
    expect(secondAction().textContent).toBe(added);
    expect(secondAction().disabled).toBe(true);
  });
});

it.each(['en', 'ar'] as const)('focuses the next removal button, previous button, then empty cart heading (%s)', async lang => {
  const { document, root } = await createTestRoot();
  const students = [1, 2, 3].map(id => ({ id, firstName: `Child ${id}`, birthYear: 2018 }));
  let items = students.map(s => ({ studentId: s.id, studentName: s.firstName, courseRunId: 10,
    programNameEn: 'Robotics', weekday: 1, time: '12:00', totalSar: 100 }));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'DELETE') {
      const id = Number(new URL(url, 'https://example.org').searchParams.get('studentId'));
      items = items.filter(item => item.studentId !== id);
    }
    const totalSar = items.length * 100;
    return Response.json(url.endsWith('/me') ? { students } : url.endsWith('/runs') ? { runs: [] } :
      url.endsWith('/config') ? {} : { items, totalSar, subtotalSar: totalSar, discountSar: 0, kitSar: 0 });
  });
  try {
    await act(async () => { root.render(createElement(EnrollFlow, { lang })); });
    const [first, middle, last] = document.querySelectorAll<HTMLButtonElement>('.enr-cart-line button');
    const heading = document.querySelector<HTMLElement>('.enr-cart h3')!;
    expect(heading.getAttribute('tabindex')).toBe('-1');
    for (const [button, target] of [[middle, last], [last, first], [first, heading]] as const) {
      const focus = vi.spyOn(target, 'focus');
      await act(async () => { button.click(); });
      expect(button.isConnected).toBe(false);
      expect(focus).toHaveBeenCalledOnce();
    }
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
