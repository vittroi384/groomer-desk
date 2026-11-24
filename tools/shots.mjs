// README용 화면 사진을 assets/ 에 만든다. 시연용 자료만 쓴다. 먼저 `npm run dev -- --port 5199`.
import { chromium } from 'playwright-core';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const base = process.env.BASE_URL ?? 'http://localhost:5199';
const b = await chromium.launch({ channel: 'msedge' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', deviceScaleFactor: 2 });
const p = await ctx.newPage();
const go = async (path, wait) => {
  await p.goto(base + path);
  await p.locator(wait).first().waitFor();
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(500);
};
const shot = (name) => p.screenshot({ path: join(out, `${name}.png`) });

await go('/pets', '.page');
await p.getByRole('button', { name: '시연용 자료 넣어 보기' }).click();
await p.locator('.pet-card').first().waitFor();
await go('/admin/settings', '.page');
await p.getByRole('button', { name: '시연용 가게 넣기' }).click();
// 홈의 안내 띠는 닫고 찍는다
await go('/', '.bento');
const close = p.locator('.announce .icon-btn');
if (await close.count()) await close.first().click();
await p.waitForTimeout(300);
await shot('main');
await go('/calendar?view=week', '.event');
await shot('calendar');
await go('/pets', '.pet-card');
await shot('pets');
await go('/sales', '.stats');
await shot('sales');
await go('/admin', '.stats');
await shot('admin');
// 폰: 손님 예약 페이지, 홈
await p.setViewportSize({ width: 390, height: 844 });
await go('/book', '.slot-trigger');
await p.locator('.day-strip').evaluate((e) => e.closest('form').scrollIntoView({ block: 'start' }));
await p.locator('.slot-trigger').click();
await p.waitForTimeout(400);
await shot('mobile-book');
await go('/', '.bento');
await shot('mobile-home');
await b.close();
console.log('assets 에 7장 저장');
