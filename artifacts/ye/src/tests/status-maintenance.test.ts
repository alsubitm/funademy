/**
 * Uptime check + background maintenance (Dec 2026, before the 3 Jan 2027
 * launch). On autoscale the in-process timer stops while an instance sleeps,
 * so GET /svc/status — pinged by an external uptime monitor — reports DB
 * health and drives the shared maintenance pass after responding:
 * - 200 `{ ok, db, time }` when the DB answers, 503 when it fails or hangs;
 * - maintenance runs after the response, at most once per window across all
 *   instances (DB-backed limiter), never twice at once in one process;
 * - a failing job never breaks the response or the other jobs;
 * - the trial-followup trigger sends a derived key, never SESSION_SECRET;
 * - adding the starter articles clears the blog list cache right away;
 * - maintenance code stays safe to bundle into instrumentation.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const h = vi.hoisted(() => ({
  scheduled: [] as Array<(() => unknown) | Promise<unknown>>,
  purgeExpiredChat: vi.fn(async () => ({ purged: 0 })),
  sweepAbuseRetention: vi.fn(async () => undefined),
  sweepStalePayments: vi.fn(async () => ({ settled: 0, expired: 0, errors: 0 })),
  flushOutboxServer: vi.fn(async () => undefined),
  processDueTrialCommunications: vi.fn(async () => ({ sent: 0, failed: 0 })),
  runEnrollmentLapse: vi.fn(async () => ({ paused: 0, released: 0 })),
  sendRenewalReminders: vi.fn(async () => ({ sent: 0, failed: 0 })),
  seedStarterArticles: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    // Next runs after() tasks once the response has been sent; capture them so
    // each test decides when they run.
    after: vi.fn((task: (() => unknown) | Promise<unknown>) => {
      h.scheduled.push(task);
    }),
  };
});
vi.mock('@/lib/chat-retention', () => ({ purgeExpiredChat: h.purgeExpiredChat }));
vi.mock('@/lib/abuse-retention', () => ({ sweepAbuseRetention: h.sweepAbuseRetention }));
vi.mock('@/lib/pay-core', () => ({ sweepStalePayments: h.sweepStalePayments }));
vi.mock('@/lib/xapiOutbox', () => ({ flushOutboxServer: h.flushOutboxServer }));
vi.mock('@/lib/enrollment-lapse', () => ({ runEnrollmentLapse: h.runEnrollmentLapse }));
vi.mock('@/lib/renewal-reminders', () => ({ sendRenewalReminders: h.sendRenewalReminders }));
vi.mock('@/lib/trial-communications', () => ({
  processDueTrialCommunications: h.processDueTrialCommunications,
}));
vi.mock('@/lib/starter-articles-seed', () => ({ seedStarterArticles: h.seedStarterArticles }));
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: h.revalidateTag,
  revalidatePath: h.revalidatePath,
}));

import { NextRequest, after } from 'next/server';
import { prisma } from '@/lib/db';
import { GET as statusGET } from '@/app/(ar)/svc/status/route';
import { POST as trialSweepPOST } from '@/app/(ar)/svc/trial-followups/sweep/route';
import { POST as blogRefreshPOST } from '@/app/(ar)/svc/blog/refresh-index/route';
import { BLOG_INDEX_TAG } from '@/lib/blog-index';
import { maintenanceRateKey, runMaintenanceOnce } from '@/lib/maintenance';
import { INTERNAL_SWEEP_HEADER, internalSweepToken } from '@/lib/internal-sweep';

const SRC = path.resolve(__dirname, '..');
const jobs = () => [
  h.purgeExpiredChat, h.sweepAbuseRetention, h.sweepStalePayments, h.runEnrollmentLapse, h.sendRenewalReminders,
  h.flushOutboxServer,
];

/** Run the after() tasks the way Next does once the response is sent. */
async function runScheduled() {
  const tasks = h.scheduled.splice(0);
  for (const task of tasks) await (typeof task === 'function' ? task() : task);
  return tasks.length;
}

async function resetWindow() {
  await prisma.$executeRaw`DELETE FROM ye_rate_limit_windows WHERE key = ${maintenanceRateKey()}`;
  await prisma.$executeRaw`DELETE FROM ye_rate_limit_hits WHERE key = ${maintenanceRateKey()}`;
}

beforeEach(async () => {
  h.scheduled.length = 0;
  for (const fn of [...jobs(), h.processDueTrialCommunications, vi.mocked(after), h.revalidateTag, h.revalidatePath]) fn.mockReset();
  // The blog already has its starter articles unless a test says otherwise.
  h.seedStarterArticles.mockReset().mockResolvedValue({ created: 0, skipped: true });
  globalThis.__yeMaintenancePass = undefined;
  // No localhost trigger unless a test opts in.
  vi.stubEnv('PORT', '');
  await resetWindow();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await resetWindow();
});

describe('GET /svc/status', () => {
  it('answers 200 with db: true, no-store, and nothing else', async () => {
    const res = await statusGET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body).toEqual({ ok: true, db: true, time: expect.any(String) });
    expect(Number.isNaN(Date.parse(body.time))).toBe(false);
    expect(Object.keys(body).sort()).toEqual(['db', 'ok', 'time']);
  });

  it('answers 503 when the database check fails, and schedules no maintenance', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await statusGET();
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: false, db: false, time: expect.any(String) });
    expect(after).not.toHaveBeenCalled();
  });

  it('answers 503 within about 3 s when the database hangs', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(prisma, '$queryRaw').mockReturnValueOnce(new Promise(() => {}) as never);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const pending = statusGET();
    await vi.advanceTimersByTimeAsync(2_900);
    let settled = false;
    void pending.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    const res = await pending;
    expect(res.status).toBe(503);
    expect((await res.json()).db).toBe(false);
  });

  it('runs maintenance after responding, at most once per window across pings', async () => {
    const first = await statusGET();
    expect(first.status).toBe(200);
    // The response is ready before any job has started.
    for (const job of jobs()) expect(job).not.toHaveBeenCalled();
    expect(await runScheduled()).toBe(1);
    for (const job of jobs()) expect(job).toHaveBeenCalledTimes(1);

    // Second ping (this or another instance) inside the window: the
    // in-process guard is clear, so only the DB-backed limiter stops it.
    expect(globalThis.__yeMaintenancePass).toBeUndefined();
    const second = await statusGET();
    expect(second.status).toBe(200);
    expect(await runScheduled()).toBe(1);
    for (const job of jobs()) expect(job).toHaveBeenCalledTimes(1);
    expect(await runMaintenanceOnce()).toEqual({ ran: false, reason: 'throttled' });

    // Once the window has passed, the next ping runs it again.
    await prisma.$executeRaw`
      UPDATE ye_rate_limit_windows
      SET hits = ARRAY[(statement_timestamp() - INTERVAL '10 minutes')::timestamp]
      WHERE key = ${maintenanceRateKey()}`;
    await statusGET();
    await runScheduled();
    for (const job of jobs()) expect(job).toHaveBeenCalledTimes(2);
  });

  it('a failing job does not break the response or stop the other jobs', async () => {
    h.purgeExpiredChat.mockRejectedValueOnce(new Error('chat purge exploded'));
    h.sweepStalePayments.mockRejectedValueOnce(new Error('provider down'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await statusGET();
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    await expect(runScheduled()).resolves.toBe(1);
    for (const job of jobs()) expect(job).toHaveBeenCalledTimes(1);
    expect(errors).toHaveBeenCalledWith('[chat-retention] periodic maintenance failed:', expect.any(Error));
    expect(errors).toHaveBeenCalledWith('[payments] periodic maintenance failed:', expect.any(Error));
  });

  it('still answers 200 if maintenance cannot be scheduled', async () => {
    vi.mocked(after).mockImplementationOnce(() => {
      throw new Error('`after` was called outside a request scope');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await statusGET();
    expect(res.status).toBe(200);
    expect((await res.json()).db).toBe(true);
  });
});

describe('runMaintenanceOnce', () => {
  it('reports failed jobs and never throws', async () => {
    h.flushOutboxServer.mockRejectedValueOnce(new Error('LRS offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: ['nelc-outbox'] });
  });

  it('does not start a second pass in the same process while one is running', async () => {
    let release!: () => void;
    h.purgeExpiredChat.mockImplementationOnce(() => new Promise((r) => { release = () => r({ purged: 0 }); }));
    const firstPass = runMaintenanceOnce();
    await vi.waitFor(() => expect(h.purgeExpiredChat).toHaveBeenCalledTimes(1));
    expect(await runMaintenanceOnce()).toEqual({ ran: false, reason: 'in_flight' });
    release();
    expect(await firstPass).toEqual({ ran: true, failed: [] });
    expect(h.sweepStalePayments).toHaveBeenCalledTimes(1);
    expect(globalThis.__yeMaintenancePass).toBeUndefined();
  });

  it('treats a pass stuck for over 30 minutes as dead', async () => {
    globalThis.__yeMaintenancePass = { startedAt: Date.now() - 31 * 60_000 };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: [] });
  });

  it('skips the pass when the limiter cannot reach the database', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('connection refused'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runMaintenanceOnce()).toEqual({ ran: false, reason: 'throttled' });
    for (const job of jobs()) expect(job).not.toHaveBeenCalled();
  });
});

describe('trial-followup localhost trigger', () => {
  const SECRET = 'status-test-session-secret';
  const sweepReq = (headers: Record<string, string>) =>
    new NextRequest('http://127.0.0.1:3999/svc/trial-followups/sweep', { method: 'POST', headers });

  it('sends a derived key, not SESSION_SECRET, and the worker route accepts only that key', async () => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('PORT', '3999');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: [] });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:3999/svc/trial-followups/sweep');
    expect(init?.method).toBe('POST');
    const sent = (init?.headers as Record<string, string>)[INTERNAL_SWEEP_HEADER];
    expect(sent).toMatch(/^[0-9a-f]{64}$/);
    expect(sent).not.toContain(SECRET);
    expect(sent).toBe(await internalSweepToken());

    expect((await trialSweepPOST(sweepReq({ [INTERNAL_SWEEP_HEADER]: sent }))).status).toBe(200);
    expect(h.processDueTrialCommunications).toHaveBeenCalledTimes(1);
    expect((await trialSweepPOST(sweepReq({ [INTERNAL_SWEEP_HEADER]: SECRET }))).status).toBe(401);
    expect((await trialSweepPOST(sweepReq({}))).status).toBe(401);
    expect(h.processDueTrialCommunications).toHaveBeenCalledTimes(1);
  });

  it('is refused and skipped when SESSION_SECRET is unset', async () => {
    vi.stubEnv('SESSION_SECRET', '');
    vi.stubEnv('PORT', '3999');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await internalSweepToken()).toBeNull();
    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await trialSweepPOST(sweepReq({ [INTERNAL_SWEEP_HEADER]: '' }))).status).toBe(401);
  });

  it('counts a non-OK worker answer as a failed job', async () => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('PORT', '3999');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: ['trial-followup'] });
  });
});

describe('blog list refresh after the starter articles', () => {
  const SECRET = 'status-test-session-secret';
  const refreshReq = (headers: Record<string, string>) =>
    new NextRequest('http://127.0.0.1:3999/svc/blog/refresh-index', { method: 'POST', headers });

  it('asks this instance to clear the blog list cache only when articles were added', async () => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('PORT', '3999');
    h.seedStarterArticles.mockResolvedValue({ created: 5, skipped: false });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: [] });
    const urls = fetchSpy.mock.calls.map(([url]) => url);
    expect(urls).toEqual(['http://127.0.0.1:3999/svc/blog/refresh-index', 'http://127.0.0.1:3999/svc/trial-followups/sweep']);
    const sent = (fetchSpy.mock.calls[0][1]?.headers as Record<string, string>)[INTERNAL_SWEEP_HEADER];
    expect(sent).toBe(await internalSweepToken());

    expect((await blogRefreshPOST(refreshReq({ [INTERNAL_SWEEP_HEADER]: sent }))).status).toBe(200);
    expect(h.revalidateTag).toHaveBeenCalledWith(BLOG_INDEX_TAG);
    expect(h.revalidatePath).toHaveBeenCalledWith('/blog');
    expect(h.revalidatePath).toHaveBeenCalledWith('/en/blog');
  });

  it('does not call the refresh when nothing was added', async () => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('PORT', '3999');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    expect(await runMaintenanceOnce()).toEqual({ ran: true, failed: [] });
    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual(['http://127.0.0.1:3999/svc/trial-followups/sweep']);
  });

  it('refuses callers without the derived key', async () => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    expect((await blogRefreshPOST(refreshReq({ [INTERNAL_SWEEP_HEADER]: SECRET }))).status).toBe(401);
    expect((await blogRefreshPOST(refreshReq({}))).status).toBe(401);
    vi.stubEnv('SESSION_SECRET', '');
    expect((await blogRefreshPOST(refreshReq({ [INTERNAL_SWEEP_HEADER]: '' }))).status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });
});

describe('instrumentation bundling guard', () => {
  const source = (file: string) => readFileSync(path.join(SRC, file), 'utf8');
  const staticImports = (file: string) =>
    [...source(file).matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  const dynamicImports = (file: string) =>
    [...source(file).matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);

  it('maintenance code reachable from instrumentation.ts has no static server-only imports', () => {
    expect(staticImports('instrumentation.ts')).toEqual([]);
    expect(staticImports('lib/maintenance.ts')).toEqual(['@/lib/internal-sweep']);
    expect(staticImports('lib/internal-sweep.ts')).toEqual([]);
    // The limiter it loads must stay free of Node built-ins (node:net broke the build once).
    expect(source('lib/rate-window.ts')).not.toMatch(/from ['"](node:)?(net|fs|child_process|crypto)['"]/);
    // lib/db.ts loads the national-ID vault, so the vault and its catch-up job
    // load Node's crypto only through a webpackIgnore'd dynamic import.
    for (const file of ['lib/db.ts', 'lib/national-id-vault.ts', 'lib/national-id-migrate.ts']) {
      expect(source(file)).not.toMatch(/from ['"](node:)?(net|fs|child_process|crypto)['"]/);
    }
    expect(source('lib/national-id-vault.ts')).toContain("import(/* webpackIgnore: true */ 'crypto')");
  });

  it('the timer delegates to the shared pass, which never loads the Google connector', () => {
    expect(dynamicImports('instrumentation.ts')).toContain('@/lib/maintenance');
    expect(source('instrumentation.ts')).not.toContain('SESSION_SECRET');
    expect(dynamicImports('lib/maintenance.ts').sort()).toEqual([
      '@/lib/abuse-retention',
      '@/lib/chat-retention',
      '@/lib/db',
      '@/lib/db',
      '@/lib/enrollment-lapse',
      '@/lib/national-id-migrate',
      '@/lib/pay-core',
      '@/lib/rate-window',
      '@/lib/renewal-reminders',
      '@/lib/starter-articles-seed',
      '@/lib/xapiOutbox',
    ]);
  });
});
