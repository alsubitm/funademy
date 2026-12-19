/**
 * Owner, 19 Dec 2026: "remove whatsapp button". The floating green WhatsApp
 * button is gone from every page; booking and registration are online only.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'tests' ? [] : sources(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe('no floating WhatsApp button', () => {
  it('the component no longer exists and no page renders it', () => {
    expect(existsSync(path.join(SRC, 'components/WhatsAppFloat.tsx'))).toBe(false);
    const offenders = sources(SRC).filter((file) => {
      const text = readFileSync(file, 'utf8');
      return text.includes('WhatsAppFloat') || /className=["']wa["']/.test(text);
    });
    expect(offenders.map((f) => path.relative(SRC, f))).toEqual([]);
  });
});
