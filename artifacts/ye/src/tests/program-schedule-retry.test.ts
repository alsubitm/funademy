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

it.each([
  { lang: 'en', retry: 'Check seats again', checking: 'Checking seats…', time: '5:00 PM',
    labels: ['1 seat left', 'Full - Waitlist', '3 seats left'] },
  { lang: 'ar', retry: 'إعادة التحقق من المقاعد', checking: 'جارٍ التحقق من المقاعد…', time: '٥:٠٠ م',
    labels: ['تبقّى مقعد واحد', 'مكتمل - قائمة انتظار', '٣ مقاعد متبقية'] },
] as const)('keeps times on failed retry and restores fresh labels in $lang', async ({ lang, retry, checking, time, labels }) => {
  states.values = [];
  const initialSlots = [1, 2, 3].map(id => ({
    id, programId: 1, weekday: id, time: '17:00', format: 'online' as const,
    nextStartsAt: new Date(Date.UTC(2040, 0, 1 + id, 14)),
    location: null, capacity: 8, seatsLeft: null, active: true,
  }));
  const stored = initialSlots.map(slot => ({ ...slot, capacity: 5, seatsLeft: 4 }));
  findUnique.mockResolvedValue({ slots: stored });
  withTrialSeats.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(stored.map((slot, i) => ({ ...slot, seatsLeft: [1, 0, 3][i] })));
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
  expect(failed.html.split(time)).toHaveLength(4);
  expect(failed.html.match(/sched-seats unknown/g)).toHaveLength(3);
  expect(failed.html).toContain(retry);
  await failed.click!();
  expect(findUnique).toHaveBeenLastCalledWith(expect.objectContaining({ where: { slug: 'smartivo' } }));
  expect(withTrialSeats).toHaveBeenLastCalledWith(stored, expect.any(Date));
  const done = render();
  expect(done.click).toBeUndefined();
  expect(done.html).not.toContain('unknown');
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
    withTrialSeats.mockResolvedValueOnce(stored);
    await stale.click!();
    expect(render().click).toBeUndefined();
    expect(render().html).not.toContain('unknown');
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
