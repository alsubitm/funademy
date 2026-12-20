import { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ProgramSchedule } from '@/app/(ar)/programs/[slug]/ProgramSchedule';

const { states, findUnique, withTrialSeats, effect } = vi.hoisted(() => ({
  effect: vi.fn(),
  states: { values: [] as unknown[], cursor: 0 }, findUnique: vi.fn(), withTrialSeats: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ prisma: { program: { findUnique } } }));
vi.mock('@/lib/trial-capacity', () => ({ withTrialSeats }));
// Retain hook state across static renders so we can exercise the actual button handler.
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useEffect: effect,
  useState(initial: unknown) {
    const i = states.cursor++;
    if (!(i in states.values)) states.values[i] = initial;
    return [states.values[i], (value: unknown) => { states.values[i] = value; }];
  },
}));

function buttonHandler(node: ReactNode): (() => Promise<void>) | undefined {
  if (!isValidElement<{ children?: ReactNode; onClick?: () => Promise<void> }>(node)) return;
  if (node.type === 'button') return node.props.onClick;
  return Children.toArray(node.props.children).map(buttonHandler).find(Boolean);
}

const locales = [
  { lang: 'en', retry: 'Check seats again', checking: 'Checking seats…',
    old: '5:00 PM', withdrawn: '6:00 PM', moved: '7:30 PM', empty: 'No slots currently available.',
    labels: ['1 seat left', 'Full - Waitlist', '3 seats left'] },
  { lang: 'ar', retry: 'إعادة التحقق من المقاعد', checking: 'جارٍ التحقق من المقاعد…',
    old: '٥:٠٠ م', withdrawn: '٦:٠٠ م', moved: '٧:٣٠ م', empty: 'لا توجد مواعيد متاحة حالياً.',
    labels: ['تبقّى مقعد واحد', 'مكتمل - قائمة انتظار', '٣ مقاعد متبقية'] },
] as const;

async function failedRetry({ lang, retry, checking, old, withdrawn }: typeof locales[number]) {
  states.values = [];
  const initialSlots = [1, 2, 3].map(id => ({
    id, programId: 1, weekday: id, time: `${16 + id}:00`, format: 'online' as const,
    nextStartsAt: new Date(Date.UTC(2040, 0, 1 + id, 13 + id)),
    location: null, capacity: 8, seatsLeft: null, active: true,
  }));
  const stored = initialSlots.map(slot => ({ ...slot, capacity: 5, seatsLeft: 4 }));
  findUnique.mockResolvedValueOnce({ slots: stored });
  withTrialSeats.mockRejectedValueOnce(new Error('offline'));
  function render() {
    states.cursor = 0;
    const tree = ProgramSchedule({ slug: 'smartivo', initialSlots, lang });
    return { html: renderToStaticMarkup(tree), click: buttonHandler(tree) };
  }
  const first = render();
  expect(first.html).toContain(retry);
  const pending = first.click!();
  expect(render().html).toContain(checking);
  expect(render().html).toContain('disabled');
  await pending;
  const failed = render();
  expect(failed.html).toContain(old);
  expect(failed.html).toContain(withdrawn);
  expect(failed.html.match(/sched-seats unknown/g)).toHaveLength(3);
  expect(failed.html).toContain(retry);
  return { stored, render, retryAgain: failed.click! };
}

it.each(locales)('replaces moved and withdrawn times with the current schedule in $lang', async locale => {
  const { stored, render, retryAgain } = await failedRetry(locale);
  const active = [
    { ...stored[0], time: '19:30' },
    stored[2],
    { ...stored[2], id: 4, weekday: 4, time: '20:00' },
  ];
  findUnique.mockResolvedValue({ slots: active });
  withTrialSeats.mockResolvedValueOnce(active.map((slot, i) => ({ ...slot, seatsLeft: [1, 0, 3][i] })));
  await retryAgain();
  expect(findUnique).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { slug: 'smartivo' },
    include: { slots: expect.objectContaining({ where: { active: true } }) },
  }));
  expect(withTrialSeats).toHaveBeenLastCalledWith(active, expect.any(Date));
  const done = render();
  expect(done.click).toBeUndefined();
  expect(done.html).not.toContain('unknown');
  expect(done.html.match(/<time /g)).toHaveLength(3);
  expect(done.html).toContain(locale.moved);
  expect(done.html).not.toContain(locale.old);
  expect(done.html).not.toContain(locale.withdrawn);
  const { lang, labels, retry, checking } = locale;
  for (const label of labels) expect(done.html).toContain(label);

  vi.useFakeTimers();
  const cleanup = effect.mock.lastCall![0]();
  try {
    vi.advanceTimersByTime(299_999);
    expect(render().click).toBeUndefined();
    vi.advanceTimersByTime(1);
    const refresh = render();
    expect(refresh.html).toContain(lang === 'ar' ? 'تحديث توفر المقاعد' : 'Refresh seat availability');
    const times = refresh.html.match(/<time.*?<\/time>/g);
    withTrialSeats.mockRejectedValueOnce(new Error('offline'));
    const request = refresh.click!();
    expect(render().html).toContain(checking);
    await request;
    const stale = render();
    expect(stale.html.match(/<time.*?<\/time>/g)).toEqual(times);
    expect(stale.html.match(/sched-seats unknown/g)).toHaveLength(3);
    for (const label of labels) expect(stale.html).not.toContain(label);
    expect(stale.html).toContain(retry);
    withTrialSeats.mockResolvedValueOnce(active);
    await stale.click!();
    expect(render().click).toBeUndefined();
    expect(render().html).not.toContain('unknown');
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});

it.each(locales)('shows the confirmed empty schedule after all times are withdrawn in $lang', async locale => {
  const { render, retryAgain } = await failedRetry(locale);
  findUnique.mockResolvedValueOnce({ slots: [] });
  withTrialSeats.mockResolvedValueOnce([]);
  await retryAgain();
  const done = render();
  expect(done.html).toContain(locale.empty);
  expect(done.html).not.toContain('<time');
  expect(done.html).not.toContain('sched-seats');
  expect(done.click).toBeUndefined();
});
