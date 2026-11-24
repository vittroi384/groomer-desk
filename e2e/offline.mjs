// 배포판(vite preview)에서 설치 정보와 오프라인 동작을 확인한다. 먼저 `npm run build`.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'http://localhost:5300';
const ok = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
  if (!cond) process.exitCode = 1;
};

const server = spawn('npx', ['vite', 'preview', '--port', '5300', '--strictPort'], { cwd: project, shell: true, stdio: 'ignore' });
try {
  // 서버가 뜰 때까지 기다린다
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const browser = await chromium.launch({ channel: 'msedge' });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.locator('.page').waitFor();

  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel=manifest]')?.getAttribute('href');
    const res = await fetch(href);
    return { status: res.status, json: await res.json() };
  });
  ok(manifest.status === 200 && manifest.json.display === 'standalone' && manifest.json.icons.length >= 3, '설치 정보: 이름·전체 화면 방식·아이콘');
  for (const icon of ['/icon-192.png', '/icon-512.png', '/apple-touch-icon.png']) {
    const res = await page.request.get(base + icon);
    ok(res.status() === 200 && res.headers()['content-type'].includes('png'), `아이콘 ${icon}`);
  }

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // 서비스 워커가 화면을 맡게 한 번 다시 연다
  await page.locator('.page').waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.waitForTimeout(4000); // 나머지 화면까지 미리 받아 저장될 시간

  await ctx.setOffline(true);
  await page.goto(base + '/calendar');
  await page.locator('.timegrid, .month').first().waitFor({ timeout: 8000 });
  ok(await page.getByRole('heading', { name: '일정' }).isVisible(), '인터넷을 끊어도 앱이 열림(다른 주소로 바로 들어가도)');
  await page.goto(base + '/settings?tab=look');
  await page.getByText('인터넷 없이 열기').waitFor();
  ok(await page.locator('.line', { hasText: '인터넷 없이 열기' }).getByText('켜짐').isVisible(), '설정에 오프라인 "켜짐" 표시');
  for (const [p, sel] of [['/sales', '.stats'], ['/reports', '.page'], ['/admin', '.stats'], ['/book', '.public-head']]) {
    await page.goto(base + p);
    await page.locator(sel).first().waitFor({ timeout: 8000 });
  }
  ok(true, '따로 싣는 화면(매출·보고서·관리자·예약 페이지)도 인터넷 없이 열림');
  await ctx.setOffline(false);
  await browser.close();
} finally {
  // 띄운 서버를 정리한다(윈도우에서는 자식까지 같이 끈다)
  spawn('taskkill', ['/pid', String(server.pid), '/t', '/f'], { shell: true, stdio: 'ignore' });
}
