/** Explicit, reversible test registration. Never target a published host or remove another workspace's webhook. */
import { hookKey, testConfig } from '../src/lib/tabby-test';

async function main() {
  const cfg = testConfig();
  const host = process.env.REPLIT_DEV_DOMAIN;
  const command = process.argv[2];
  if (
    !cfg ||
    !host ||
    !/^[a-z0-9.-]+\.replit\.dev$/.test(host) ||
    !['register', 'remove', 'check'].includes(command)
  ) {
    throw new Error(
      'Use NODE_ENV=development pnpm exec tsx scripts/tabby-test-webhook.ts check|register|remove in the test workspace.',
    );
  }
  const endpoint = 'https://api.tabby.sa/api/v1/webhooks';
  const url = `https://${host}/svc/tabby-test?webhook=1`;
  const headers = {
    Authorization: `Bearer ${cfg.secret}`,
    'X-Merchant-Code': cfg.merchantCode,
    'Content-Type': 'application/json',
  };
  const request = async (method: string, path = '', body?: object) => {
    const res = await fetch(endpoint + path, {
      method,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Webhook API: ${res.status}`);
    return res;
  };
  const hooks: { id: string; url: string; header?: { title: string } }[] = await (
    await request('GET')
  ).json();
  const existing = hooks.find((h) => h.url === url);
  if (command === 'register' && !existing) {
    await request('POST', '', { url, is_test: true, header: { title: 'X-Funademy-Tabby', value: hookKey() } });
    console.log('Test webhook registered. Remove before leaving this workspace.');
  } else if (
    command === 'remove' &&
    existing &&
    existing.header?.title?.toLowerCase() === 'x-funademy-tabby'
  ) {
    await request('DELETE', '/' + encodeURIComponent(existing.id));
    console.log('Removed this workspace’s test webhook.');
  } else console.log(existing ? 'Registered' : 'Not registered');
}
main().catch(() => {
  console.error('Test webhook command failed. Check configuration and registration before retrying.');
  process.exitCode = 1;
});
