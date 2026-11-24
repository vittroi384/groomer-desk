import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from './en';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !name.endsWith('.test.ts') && name !== 'en.ts' ? [path] : [];
  });
}

/** 코드에서 t('…')로 감싼 한국어 원문을 모은다. */
function sourceStrings(): string[] {
  const found = new Set<string>();
  for (const file of files('src')) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/\bt\(\s*(['"])((?:\.|(?!\1).)*)\1/g)) found.add(m[2].replace(/\'/g, "'"));
    for (const m of text.matchAll(/\bt\(\{([^}]*)\}/g)) for (const s of m[1].matchAll(/'([^']*[가-힣][^']*)'/g)) found.add(s[1]);
    for (const m of text.matchAll(/(?:label|title): '([^']*[가-힣][^']*)'/g)) found.add(m[1]);
  }
  return [...found];
}

describe('영어 번역', () => {
  it('화면 글자마다 영어가 있다', () => {
    const missing = sourceStrings().filter((s) => !(s in en));
    expect(missing).toEqual([]);
  });
  it('채울 자리({n} 등)가 원문과 같다', () => {
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    const broken = Object.entries(en).filter(([ko, value]) => slots(ko) !== slots(value)).map(([ko]) => ko);
    expect(broken).toEqual([]);
  });
});
