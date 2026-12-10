/**
 * Google AdSense on the blog only (owner request, 9 Dec 2026): the owner-panel
 * switch and ID, non-personalised ads without cookie consent, ads.txt, the
 * site-ownership tag, and no ad code on any other page.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/lib/site-settings', () => ({ getSiteSettings: async () => settings.value }));

import { ADSENSE_CONSENT_CODE, adsenseClient, adsenseScriptSrc } from '@/lib/adsense';
import { BlogAdSense } from '@/components/ads/AdSense';
import { GET as adsTxt } from '@/app/ads.txt/route';
import { SETTING_DEFS } from '@/lib/site-settings-defs';

const SRC = path.resolve(__dirname, '..');
const ID = 'ca-pub-2170433211489805';
const read = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8');

describe('AdSense ID and loader', () => {
  it('accepts only a real publisher ID', () => {
    expect(adsenseClient({ 'tracking.adsenseClientId': ID })).toBe(ID);
    expect(adsenseClient({ 'tracking.adsenseClientId': "ca-pub-1');alert(1)//" })).toBe('');
    expect(adsenseScriptSrc('nope')).toBe('');
    expect(SETTING_DEFS['tracking.adsenseClientId'].default()).toBe(ID);
    expect(SETTING_DEFS['switch.blogAds'].default()).toBe(true);
  });

  it('asks Google for non-personalised ads unless the visitor accepted cookies', () => {
    expect(ADSENSE_CONSENT_CODE).toContain("localStorage.getItem('fa_consent')==='granted'");
    expect(ADSENSE_CONSENT_CODE).toContain('requestNonPersonalizedAds=ok?0:1');
    expect(ADSENSE_CONSENT_CODE).not.toContain('adsbygoogle.js');
    expect(adsenseScriptSrc(ID)).toBe(`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ID}`);
  });
});

describe('blog pages', () => {
  it("carry Google's standard tag, only while the owner-panel switch is on", async () => {
    settings.value = { 'switch.blogAds': true, 'tracking.adsenseClientId': ID };
    expect(renderToStaticMarkup((await BlogAdSense())!)).toBe(
      `<script async="" src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ID}" crossorigin="anonymous"></script>`,
    );
    settings.value = { 'switch.blogAds': false, 'tracking.adsenseClientId': ID };
    expect(await BlogAdSense()).toBeNull();
    settings.value = { 'switch.blogAds': true, 'tracking.adsenseClientId': '' };
    expect(await BlogAdSense()).toBeNull();
  });

  it('are the only pages with ad code', () => {
    for (const rel of ['app/(ar)/blog/layout.tsx', 'app/en/blog/layout.tsx']) {
      expect(read(rel)).toContain('<BlogAdSense />');
      // Leaving the blog after the ads loaded loads the next page fresh, without Google's ad script.
      expect(read(rel)).toContain('<BlogAdsBoundary />');
    }
    const boundary = read('components/ads/BlogAdsBoundary.tsx');
    expect(boundary).toContain('script[src*="adsbygoogle.js"]');
    expect(boundary).toContain('window.location.reload()');
    // A change of cookie choice also switches blog ads between personalised and not.
    expect(read('components/tracking/Tracking.tsx')).toContain("ads.requestNonPersonalizedAds = consent === 'granted' ? 0 : 1");
    const users: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) { if (name !== 'tests') walk(full); continue; }
        if (/\.(tsx?|jsx?)$/.test(name) && readFileSync(full, 'utf8').includes('<BlogAdSense')) users.push(path.relative(SRC, full));
      }
    };
    walk(SRC);
    expect(users.sort()).toEqual(['app/(ar)/blog/layout.tsx', 'app/en/blog/layout.tsx']);
  });
});

describe('site ownership and disclosure', () => {
  it('serves ads.txt for the publisher, or nothing without a valid ID', async () => {
    settings.value = { 'tracking.adsenseClientId': ID };
    const res = await adsTxt();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('google.com, pub-2170433211489805, DIRECT, f08c47fec0942fa0\n');
    settings.value = { 'tracking.adsenseClientId': 'bad' };
    expect((await adsTxt()).status).toBe(404);
  });

  it('tags every page for AdSense site ownership and tells visitors about the blog ads', () => {
    for (const rel of ['app/(ar)/layout.tsx', 'app/en/layout.tsx']) {
      expect(read(rel)).toContain('<meta name="google-adsense-account" content={adsenseClient(settings)} />');
      // The consent flag is set in <head>, ahead of the blog tag.
      expect(read(rel)).toContain('{blogAdsOn(settings) ? <script dangerouslySetInnerHTML={{ __html: ADSENSE_CONSENT_CODE }} /> : null}');
    }
    expect(read('app/(ar)/privacy/page.tsx')).toContain('إعلانات المدونة (Google AdSense)');
    expect(read('app/en/privacy/page.tsx')).toContain('Blog ads (Google AdSense)');
    expect(read('components/tracking/Tracking.tsx')).toContain('إعلانات جوجل في المدونة');
  });
});
