// 가게 화면 전체 흐름을 브라우저(Edge)로 확인한다. 먼저 `npm run dev -- --port 5199` 를 띄워 둔다.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.BASE_URL ?? 'http://localhost:5199';
let page;
// SHOTS=1 이면 e2e/out 에 화면 사진을 남긴다(평소에는 찍지 않는다).
const shots = process.env.SHOTS ? path.join(here, 'out') : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = async (name, fullPage = false) => {
  if (!shots) return;
  await page.waitForTimeout(450); // 화면 전환 효과가 끝난 뒤에 찍는다
  return page.screenshot({ path: path.join(shots, `${name}.png`), fullPage });
};
const ok = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
  if (!cond) process.exitCode = 1;
};
const errors = [];
const routes = ['/', '/calendar', '/pets', '/boarding', '/messages', '/requests', '/sales', '/reports', '/marketing', '/services', '/products', '/staff', '/forms', '/settings', '/more', '/pets/new', '/visits/new', '/book', '/intake'];

const browser = await chromium.launch({ channel: 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', deviceScaleFactor: 2, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const save = (name = '저장') => page.getByRole('button', { name, exact: true }).click();

// 1. 빈 상태 → 시연용 자료
await page.goto(base + '/pets');
await page.locator('.page').waitFor();
ok(await page.getByText('아직 등록한 고객이 없어요').isVisible(), '빈 고객 목록 안내');
await page.getByRole('button', { name: '시연용 자료 넣어 보기' }).click();
ok((await page.locator('.pet-items > li').count()) === 6, '시연용 자료 6마리');

// 2. 고객 추가: 번호 3개
await page.goto(base + '/pets/new');
await page.getByLabel('이름', { exact: true }).fill('구름');
await page.getByRole('button', { name: '엄마' }).click();
await page.getByLabel('전화번호').first().fill('010-1234-5678');
await page.getByRole('button', { name: '번호 추가' }).click();
await page.getByRole('button', { name: '아빠' }).nth(1).click();
await page.getByLabel('전화번호').nth(1).fill('010-2222-3333');
await page.getByRole('button', { name: '번호 추가' }).click();
await page.getByRole('button', { name: '딸' }).nth(2).click();
await page.getByLabel('전화번호').nth(2).fill('010-9999-0000');
await page.getByLabel('주의점').fill('귀 만지면 싫어해요');
await page.getByRole('button', { name: 'M', exact: true }).click();
await page.locator('summary', { hasText: '주의·건강' }).click();
await page.getByRole('button', { name: '입질' }).click();
await save();
await page.waitForURL(/\/pets\/[0-9a-f-]+$/);
await page.locator('.contacts').waitFor();
ok((await page.locator('.contacts > li').count()) === 3, '상세에 연락처 3개');
ok(await page.getByText('구름네').first().isVisible(), '가족 이름 자동 채움');
ok(await page.locator('.tag-warn', { hasText: '입질' }).first().isVisible(), '행동 표시');
const petUrl = page.url();
await shot('m-pet');

// 찾기
await page.goto(base + '/pets');
await page.getByRole('searchbox').fill('0000');
ok((await page.locator('.pet-items > li').count()) === 1 && (await page.getByText('딸 010-9999-0000').isVisible()), '딸 번호 뒷자리로 찾고 맞은 번호 표시');

// 3. 미용 예약 → 금액 → 도착·완료 → 결제
await page.goto(petUrl);
await page.getByRole('link', { name: '미용 예약' }).click();
await page.getByRole('button', { name: /전체 미용/ }).click();
await page.getByRole('button', { name: /발톱 정리/ }).click();
ok((await page.locator('.total strong').innerText()) === '60,000원', 'M 크기 전체 미용 55,000 + 발톱 5,000 = 60,000원');
await page.getByLabel('가족에게 남길 말').fill('오늘 얌전히 잘했어요');
await page.getByLabel('내 메모').fill('7mm, 얼굴 동글게');
await shot('m-visit-new', true);
await save('예약 저장');
await page.waitForURL(/\/visits\/[0-9a-f-]+$/);
const visitUrl = page.url();
await page.getByRole('button', { name: '도착 처리' }).click();
await page.getByRole('button', { name: '완료 처리' }).click();
ok(await page.locator('.page-actions .pill-done').isVisible(), '도착·완료 누르면 완료 상태');
await page.getByRole('button', { name: '받음', exact: true }).click();
ok(await page.getByText('다 받았어요').isVisible(), '받음 누르면 남은 돈 0');
ok(await page.getByRole('link', { name: /6주 뒤 다음 예약 잡기/ }).isVisible(), '완료 뒤 다음 예약 권유');
await shot('m-visit', true);

// 4. 호텔 예약 + 돌봄 기록 + 소식
await page.goto(petUrl);
await page.getByRole('link', { name: '호텔 예약' }).click();
await page.getByRole('button', { name: '3박' }).click();
await page.getByRole('button', { name: /호텔 1박/ }).click();
ok((await page.locator('.total strong').innerText()) === '105,000원', '호텔 35,000 × 3박 = 105,000원');
await save('예약 저장');
await page.waitForURL(/\/visits\/[0-9a-f-]+$/);
await page.getByRole('button', { name: '입실 처리' }).click();
await page.getByRole('button', { name: '밥', exact: true }).click();
ok((await page.locator('.care-log > li').count()) === 1, '돌봄 기록 한 번 눌러 남김');
await page.getByPlaceholder('밥 잘 먹고 산책했어요').fill('밥 다 먹었어요');
await page.getByRole('button', { name: '올리기' }).click();
ok(await page.locator('.updates li').getByText('밥 다 먹었어요').isVisible(), '가족 소식 올림');

// 5. 가족 링크
await page.goto(petUrl);
const link = await page.getByRole('link', { name: '열어 보기' }).getAttribute('href');
await page.goto(link);
await page.locator('.public .card').first().waitFor();
const body = await page.locator('body').innerText();
ok(body.includes('오늘 얌전히 잘했어요') && body.includes('밥 다 먹었어요'), '가족 링크에 가족 메모와 소식');
ok(!body.includes('7mm') && !body.includes('귀 만지면') && !body.includes('010-') && !body.includes('60,000'), '가족 링크에 내 메모·주의점·번호·금액 없음');
ok((await page.locator('.tabbar, .sidebar').count()) === 0, '가족 링크에 관리 메뉴 없음');
await shot('m-family', true);

// 6. 동의서 서명
await page.goto(petUrl);
await page.getByRole('tab', { name: /동의서/ }).click();
await page.getByRole('button', { name: '서명 받기' }).click();
await page.getByLabel('서명하는 분 이름').fill('김엄마');
const box = await page.locator('.sign canvas').boundingBox();
await page.mouse.move(box.x + 30, box.y + 40);
await page.mouse.down();
await page.mouse.move(box.x + 120, box.y + 70, { steps: 6 });
await page.mouse.move(box.x + 200, box.y + 30, { steps: 6 });
await page.mouse.up();
await page.getByRole('button', { name: '서명 저장' }).click();
ok(await page.locator('.signature').getByText('김엄마').isVisible(), '서명 받아 저장');

// 7. 메시지: 보낼 알림
await page.goto(base + '/messages');
await page.locator('.list > li').first().waitFor();
const dueBefore = await page.locator('.list > li').count();
ok(dueBefore >= 2, `보낼 알림이 자동으로 뽑힘 (${dueBefore}건)`);
await page.getByRole('button', { name: '보내기' }).first().click();
ok((await page.locator('.modal textarea').inputValue()).length > 10, '문구가 채워짐');
await shot('m-send');
await page.getByRole('button', { name: '복사하고 보냄 표시' }).click();
await page.locator('.modal').waitFor({ state: 'detached' });
ok((await page.locator('.list > li').count()) === dueBefore - 1, '보내면 목록에서 빠짐');

// 8. 손님 예약 페이지 → 요청 수락
await page.goto(base + '/book');
await page.getByLabel('반려동물 이름').fill('모카');
await page.getByLabel('보호자 이름').fill('박보호');
await page.getByLabel('전화번호', { exact: true }).fill('010-4444-8888');
ok((await page.locator('.public .table .tr').count()) >= 4, '손님 예약 페이지: 가격표가 보임');
ok(await page.getByRole('button', { name: '시간을 골라 주세요' }).isDisabled(), '손님 예약 페이지: 시간을 고르기 전에는 못 보냄');
await page.locator('.slot-trigger').click(); await page.locator('.slot-opt').last().click();
await page.locator('.consent input').check();
await page.getByRole('button', { name: '요청 보내기' }).click();
ok(await page.getByText('요청을 보냈어요').isVisible(), '손님 예약 요청 접수');
await page.goto(base + '/requests');
await page.locator('.request').first().waitFor();
ok((await page.locator('.request').count()) === 2, '새 요청 2건(시연 1 + 방금 1)');
await page.locator('.request', { hasText: '모카' }).getByRole('button', { name: '받아서 예약 잡기' }).click();
await page.waitForURL(/\/visits\/[0-9a-f-]+$/);
await page.locator('.picked').waitFor();
ok(await page.locator('.picked').getByText('모카').first().isVisible(), '수락하면 새 고객과 예약이 생김');

// 9. 나머지 화면
await page.goto(base + '/');
await page.locator('.stat').first().waitFor();
ok((await page.locator('.stat').count()) === 4, '홈 통계 4칸');
await shot('m-home', true);
await page.goto(base + '/sales');
await page.getByRole('tab', { name: /못 받은 돈/ }).waitFor();
ok((await page.locator('.stat').count()) === 4, '매출·결제');
await page.getByRole('tab', { name: '횟수권' }).click();
await page.getByRole('button', { name: '팔기' }).click();
await page.getByRole('button', { name: '확인' }).click();
ok(await page.getByText('5회 남음').isVisible(), '횟수권 팔기');
await page.goto(base + '/reports');
await page.locator('.bar').first().waitFor();
ok((await page.locator('.stat').count()) === 6 && (await page.locator('.bar').count()) === 30, '보고서 통계와 30일 그래프');
await shot('m-reports', true);
await page.goto(base + '/products');
await page.locator('.stepper').first().waitFor();
const stockBefore = await page.locator('.stepper strong').first().innerText();
await page.getByRole('button', { name: /\+1$/ }).first().click();
ok(Number(await page.locator('.stepper strong').first().innerText()) === Number(stockBefore) + 1, '재고 +1');
await page.goto(base + '/staff');
await page.locator('.list').first().waitFor();
await page.getByRole('button', { name: '출근' }).first().click();
ok(await page.getByRole('button', { name: /퇴근/ }).first().isVisible(), '출근 기록');
await page.goto(base + '/services');
await page.locator('.tr-btn').first().waitFor();
await page.getByRole('button', { name: /전체 미용/ }).click();
ok(await page.getByLabel('S 가격').isVisible(), '서비스 크기별 가격 편집');
await page.keyboard.press('Escape');
await page.goto(base + '/marketing');
await page.locator('.tabs').first().waitFor();
await page.getByRole('tab', { name: /백신/ }).click();
ok((await page.locator('.list > li').count()) >= 1, '백신 만료 임박 목록');
await page.goto(base + '/boarding');
await page.locator('.occ').first().waitFor();
ok((await page.locator('.occ').count()) === 14, '호텔 2주 현황');
await shot('m-boarding', true);
await page.goto(base + '/calendar');
await page.locator('.tabs').first().waitFor();
await page.getByRole('tab', { name: '월', exact: true }).click();
ok((await page.locator('.month-day').count()) >= 28, '월 달력');
await page.getByRole('tab', { name: '주', exact: true }).click();
ok((await page.locator('.day-col').count()) === 7, '주 달력 7칸');

// 10. 넘침·누르는 곳 크기(폰)
for (const p of [...routes, new URL(petUrl).pathname, new URL(visitUrl).pathname]) {
  await page.goto(base + p);
  await page.waitForLoadState('networkidle');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, a, summary, input:not([type=hidden]):not([hidden]):not([type=checkbox]), select, textarea')]
      .filter((el) => el.offsetParent !== null && !el.closest('.timegrid, .month, .sidebar, .occupancy'))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
      .map(({ el, r }) => `${el.tagName}.${el.className}[${Math.round(r.width)}x${Math.round(r.height)}]`),
  );
  ok(over <= 0 && small.length === 0, `폰 ${p}: 가로 넘침 ${over}, 작은 버튼 ${small.slice(0, 4).join(' ')}`);
}

// 11. 영어
await page.goto(base + '/settings?tab=look');
await page.getByRole('tab', { name: 'English' }).click();
ok(await page.getByRole('heading', { name: 'Settings' }).isVisible(), '영어 전환');
for (const p of routes.slice(0, 15).filter((r) => r !== '/forms')) {
  await page.goto(base + p);
  await page.waitForLoadState('networkidle');
  const text = await page.locator('.main').innerText();
  const leftover = (text.match(/[가-힣]{2,}/g) ?? []).filter((w) => !['한국어', '멍멍살롱', '초코네', '보리네', '몽이네', '두부네', '콩이네', '구름네', '모카네'].includes(w) && !/^(초코|라떼|보리|몽이|두부|콩이|구름|모카|박보호|이지은|김엄마)/.test(w));
  const allowed = ['푸들', '말티즈', '시바견', '비숑', '골든', '리트리버', '포메라니안', '스피츠', '종합백신', '입질', '겁', '많음', '엄마', '아빠', '딸', '원장', '전체', '미용', '목욕', '부분', '호텔', '발톱', '정리', '엉킴', '풀기', '치석', '관리', '저자극', '샴푸', '덴탈', '인스타그램', '지인', '소개', '동의서', '사진', '사용', '위탁', '예약', '하루', '알림', '확인', '데리러', '오세요', '백신', '만료', '안내', '다시', '됐어요', '후기', '부탁', '생일', '축하', '회권'];
  const real = leftover.filter((w) => !allowed.some((a) => w.includes(a)));
  ok(real.length < 12, `영어 ${p}: 남은 한국어 ${[...new Set(real)].slice(0, 8).join(' ')}`);
}
await shot('m-home-en', true);
await page.goto(base + '/settings?tab=look');
await page.getByRole('tab', { name: '한국어' }).click();

// 12. PC 화면
await page.setViewportSize({ width: 1366, height: 900 });
for (const p of ['/', '/calendar', '/pets', '/boarding', '/reports', new URL(petUrl).pathname, new URL(visitUrl).pathname]) {
  await page.goto(base + p);
  await page.waitForLoadState('networkidle');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 0 && (await page.locator('.sidebar').isVisible()) && !(await page.locator('.tabbar').isVisible()), `PC ${p}: 왼쪽 메뉴 보임, 가로 넘침 ${over}`);
  await shot(`d-${p === '/' ? 'home' : p.split('/')[1]}${p.split('/').length > 2 ? '-detail' : ''}`);
}


// 13. 4차에 넣은 것 (PC 화면에서)
await page.goto(base + '/');
await page.locator('.bento').waitFor();
ok((await page.locator('.next-up').count()) === 1 && (await page.locator('.spark').count()) >= 1, '홈: 다음 차례 카드와 추세선');
await shot('d-home');

// 빠른 찾기
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('9999');
await page.locator('.palette-list button').first().waitFor();
ok((await page.locator('.palette-list button').first().innerText()).includes('구름'), '빠른 찾기: 번호 뒷자리로 고객 찾음');
await shot('d-palette');
await page.keyboard.press('Enter');
await page.waitForURL(/\/pets\/[0-9a-f-]+$/);
ok(page.url() === petUrl, '빠른 찾기: 엔터로 그 고객 화면으로');

// 지우고 되돌리기
await page.goto(base + '/products');
await page.locator('.stepper').first().waitFor();
const productsBefore = await page.locator('.stepper').count();
await page.locator('.link-row').first().click();
await page.getByRole('button', { name: '삭제', exact: true }).click();
await page.locator('.toast').waitFor();
ok((await page.locator('.stepper').count()) === productsBefore - 1, '상품 삭제');
await page.getByRole('button', { name: '되돌리기' }).click();
ok((await page.locator('.stepper').count()) === productsBefore, '되돌리기로 복구');

// 고객 걸러 보기
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
const total = await page.locator('.pet-items > li').count();
await page.getByRole('button', { name: /못 받은 돈/ }).click();
const filtered = await page.locator('.pet-items > li').count();
ok(filtered >= 1 && filtered < total, `걸러 보기: 못 받은 돈 ${filtered}/${total}`);

// 사진 카드 보기와 목록 보기
await page.getByRole('button', { name: /못 받은 돈/ }).click();
ok((await page.locator('.pet-card').count()) === total, `사진 카드로 ${total}마리 한눈에`);
await page.locator('.pet-card input[type=file]').first().setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
await page.locator('.toast', { hasText: '사진을 읽지 못했어요' }).waitFor();
const uploaded = () => page.locator('.pet-card img[src^="data:"]').count();
ok((await uploaded()) === 0, '깨진 사진은 알리고 등록하지 않음');
await page.locator('.pet-card input[type=file]').first().setInputFiles({ name: 'dog.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
await page.locator('.pet-card img[src^="data:"]').first().waitFor();
ok((await uploaded()) === 1, '카드에서 바로 사진 등록');
await shot('d-pets-cards');
await page.getByRole('button', { name: '목록으로 보기' }).click();
ok((await page.locator('.pet-list .dt-row').count()) === total, '목록 보기로 전환');
await page.getByRole('button', { name: '사진 카드로 보기' }).click();

// 일정 끌어서 옮기기
await page.goto(base + '/calendar');
await page.locator('.event').first().waitFor();
const ev = page.locator('.event', { hasText: '보리' }).first();
const hrefBefore = await ev.getAttribute('href');
const target = page.locator('.day-col').nth(5).locator('.slot').nth(2);
await ev.dragTo(target);
await page.locator('.toast').waitFor();
const moved = await page.evaluate(async (href) => {
  const el = [...document.querySelectorAll('.event')].find((e) => e.getAttribute('href') === href);
  return el ? [...el.closest('.timegrid').querySelectorAll('.day-col')].indexOf(el.closest('.day-col')) : -1;
}, hrefBefore);
ok(moved === 5, `일정 끌어서 금요일로 옮김 (칸 ${moved})`);
await shot('d-calendar');
await page.getByRole('button', { name: '되돌리기' }).click();

// 영수증
await page.goto(visitUrl + '/receipt');
await page.locator('.receipt').waitFor();
const receipt = await page.locator('.receipt').innerText();
ok(receipt.includes('전체 미용') && receipt.includes('60,000원') && receipt.includes('영수증'), '영수증에 항목과 합계');
await shot('d-receipt');

// 다크 모드
await page.goto(base + '/settings?tab=look');
await page.getByRole('tab', { name: '어둡게' }).click();
const dark = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }));
ok(dark.theme === 'dark' && dark.bg === 'rgb(18, 16, 14)', `다크 모드 적용 (${dark.bg})`);
// 글자와 바탕의 대비(색이 바뀌는 효과가 끝난 뒤에 잰다)
await page.waitForTimeout(500);
const contrast = await page.evaluate(() => {
  const lum = (c) => {
    const [r, g, b] = c.match(/\d+/g).slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) return c; } return 'rgb(18,16,14)'; };
  return [...document.querySelectorAll('.main h1, .main h2, .main .muted, .main .btn, .main label, .nav-link, .tabs button')]
    .filter((el) => el.offsetParent !== null && el.innerText.trim())
    .map((el) => ({ t: el.innerText.trim().slice(0, 12), r: ratio(getComputedStyle(el).color, bgOf(el)) }))
    .filter((x) => x.r < 4.5).map((x) => `${x.t}(${x.r.toFixed(1)})`);
});
ok(contrast.length === 0, `다크 모드 글자 대비 4.5 이상 ${contrast.slice(0, 5).join(' ')}`);
await page.goto(base + '/');
await page.locator('.bento').waitFor();
await shot('d-home-dark');
await page.goto(visitUrl);
await page.locator('.form').waitFor();
await shot('d-visit-dark');
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base + '/');
await page.locator('.bento').waitFor();
await page.getByRole('button', { name: '새로 만들기' }).click();
await page.locator('.sheet-actions').waitFor();
ok(await page.locator('.sheet-actions').getByText('호텔 예약').isVisible(), '폰: 아래 탭 가운데 + 를 누르면 새로 만들기 창');
await shot('m-home-dark');
await page.goto(base + '/settings?tab=look');
await page.getByRole('tab', { name: '밝게' }).click();
await page.goto(base + '/');
await page.locator('.bento').waitFor();
await shot('m-home', true);
await page.goto(base + '/services');
await page.locator('.tr-btn').first().click();
await page.locator('.modal').waitFor();
await shot('m-sheet');


// 14. 5차: 폰에서 끌기·눌러서 옮기기·창 끌어내리기·탭 줄
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base + '/');
await page.locator('.bento').waitFor();
const bar = await page.locator('.tabbar').boundingBox();
ok(bar.x >= 10 && bar.x + bar.width <= 380 && bar.y + bar.height < 844, '폰: 탭 줄이 화면에서 떠 있음');
ok((await page.locator('.tabbar .nav-label').count()) === 4, '폰: 탭마다 글자가 있음');
await page.mouse.wheel(0, 600);
await page.waitForTimeout(400);
ok(await page.locator('.tabbar.compact').count() === 1, '폰: 아래로 내리면 탭 줄이 줄어듦');
await page.mouse.wheel(0, -300);
await page.waitForTimeout(400);
ok(await page.locator('.tabbar.compact').count() === 0, '폰: 올리면 다시 커짐');
ok(await page.locator('.feed li').count() >= 3, '홈: 최근 활동');

// 창을 끌어내려 닫기
await page.getByRole('button', { name: '새로 만들기' }).click();
await page.locator('.modal').waitFor();
await page.waitForTimeout(350);
const head = await page.locator('.modal-head').boundingBox();
await page.mouse.move(head.x + 60, head.y + 12);
await page.mouse.down();
await page.mouse.move(head.x + 60, head.y + 160, { steps: 8 });
await page.mouse.up();
await page.locator('.modal').waitFor({ state: 'detached' });
ok(true, '폰: 창 머리를 끌어내리면 닫힘');

// 손가락으로 길게 눌러 끌어 옮기기
const tomorrow = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return d; })();
await page.goto(base + '/calendar');
await page.locator('.timegrid').waitFor();
await page.getByRole('button', { name: '다음', exact: true }).click();
const touchEv = page.locator('.event', { hasText: '보리' }).first();
await touchEv.waitFor();
await touchEv.scrollIntoViewIfNeeded();
const startAttr = await touchEv.getAttribute('style');
const from = await touchEv.boundingBox();
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const fx = from.x + from.width / 2;
const fy = from.y + 14;
await touch('touchStart', fx, fy);
await page.waitForTimeout(520); // 길게 누름
ok(await page.locator('.drag-ghost').count() === 1, '폰: 길게 누르면 끌기 시작');
for (let i = 1; i <= 6; i++) await touch('touchMove', fx, fy + i * 30);
await page.waitForTimeout(80);
await shot('m-touch-drag');
await touch('touchEnd', fx, fy + 180);
await page.locator('.toast', { hasText: '예약을 옮겼어요' }).waitFor();
const endAttr = await page.locator('.event', { hasText: '보리' }).first().getAttribute('style');
ok(startAttr !== endAttr, '폰: 손가락으로 끌어서 3시간 뒤로 옮김');
await page.getByRole('button', { name: '되돌리기' }).click();
ok((await page.locator('.event', { hasText: '보리' }).first().getAttribute('style')) === startAttr, '되돌리기로 제자리');

// 짧게 누르고 바로 움직이면 끌기가 아니라 화면 넘기기
await touch('touchStart', fx, fy);
await touch('touchMove', fx, fy + 40);
await page.waitForTimeout(500);
ok(await page.locator('.drag-ghost').count() === 0, '폰: 바로 움직이면 끌기가 시작되지 않음');
await touch('touchEnd', fx, fy + 40);

// 끌지 않고 눌러서 옮기기
await page.getByRole('button', { name: '눌러서 옮기기' }).click();
await page.locator('.event', { hasText: '보리' }).first().click();
ok(await page.locator('.move-bar').getByText('보리: 옮길 시간을 누르세요').isVisible(), '눌러서 옮기기: 예약 고름');
await page.locator('.day-col .slot').nth(1).click();
await page.locator('.toast', { hasText: '예약을 옮겼어요' }).waitFor();
ok((await page.locator('.event', { hasText: '보리' }).first().getAttribute('style')).includes('top: 30px'), '눌러서 옮기기: 9시 30분으로 옮김');
await page.getByRole('button', { name: '되돌리기' }).click();
await shot('m-calendar');
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
await shot('m-pets-cards');
await page.goto(base + '/');
await page.locator('.bento').waitFor();
await shot('m-home', true);

// PC: 옆 메뉴 접기
await page.setViewportSize({ width: 1366, height: 900 });
await page.goto(base + '/');
await page.locator('.bento').waitFor();
await page.getByRole('button', { name: '메뉴 접기' }).click();
await page.waitForTimeout(300);
ok((await page.locator('.sidebar').boundingBox()).width < 90, 'PC: 옆 메뉴가 아이콘만 남게 접힘');
await shot('d-home-collapsed');
await page.reload();
await page.locator('.bento').waitFor();
ok(await page.locator('.side-collapsed').count() === 1, 'PC: 접은 상태를 기억함');
await page.getByRole('button', { name: '메뉴 펼치기' }).click();
await shot('d-home');


// 15. 6차: PC 새 틀, 옆 패널, 줄에서 바로 삭제, 여러 개 고르기
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(base + '/');
await page.locator('.bento').waitFor();
ok(await page.locator('.topbar').isVisible() && await page.locator('.topbar').getByRole('button', { name: '새로 만들기' }).isVisible(), 'PC: 위쪽 줄(찾기·알림·새로 만들기)');
await shot('d-home');

// 일정에서 예약을 누르면 화면을 떠나지 않고 옆 패널이 열림
await page.goto(base + '/calendar');
await page.locator('.event').first().waitFor();
const calUrl = page.url();
await page.locator('.event', { hasText: '보리' }).first().click();
await page.locator('.peek').waitFor();
ok(new URL(page.url()).pathname === '/calendar' && await page.locator('.timegrid').isVisible(), '옆 패널: 일정 화면을 그대로 둔 채 열림');
await page.waitForTimeout(350); // 밀려 들어오는 효과가 끝난 뒤
const mainBox = await page.locator('.main').boundingBox();
const peekBox = await page.locator('.peek').boundingBox();
ok(mainBox.x + mainBox.width <= peekBox.x + 1, '옆 패널: 본문을 가리지 않고 밀어냄');
await shot('d-peek-visit');
const eventsBefore = await page.locator('.event').count();
await page.locator('.peek').getByRole('button', { name: '삭제' }).click();
await page.locator('.toast', { hasText: '예약을 지웠어요' }).waitFor();
ok((await page.locator('.event').count()) === eventsBefore - 1 && (await page.locator('.peek').count()) === 0, '옆 패널에서 삭제: 누른 지 두 번 만에, 화면 이동 없이');
await page.getByRole('button', { name: '되돌리기' }).click();
ok((await page.locator('.event').count()) === eventsBefore, '되돌리기로 예약 복구');

// 옆 패널에서 도착·결제까지
await page.locator('.event', { hasText: '보리' }).first().click();
await page.locator('.peek').getByRole('button', { name: '도착' }).click();
await page.locator('.peek').getByRole('button', { name: '완료' }).click();
await page.locator('.peek').getByRole('button', { name: /받음$/ }).click();
ok(await page.locator('.peek').getByText('다 받았어요').isVisible(), '옆 패널: 도착 → 완료 → 받음을 한자리에서');
await page.keyboard.press('Escape');
await page.locator('.peek').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
ok((await page.locator('.peek').count()) === 0, '옆 패널: Esc로 닫힘');

// 홈의 오늘 일정 줄: 마우스를 올리면 바로 삭제
await page.goto(base + '/boarding');
await page.locator('.occ').first().waitFor();
const rowsBefore = await page.locator('.list .row').count();
await page.locator('.list .row').first().hover();
await page.locator('.list .row').first().locator('.row-hover').click();
await page.locator('.toast', { hasText: '예약을 지웠어요' }).waitFor();
ok((await page.locator('.list .row').count()) === rowsBefore - 1, '줄에 마우스를 올려 바로 삭제');
await page.getByRole('button', { name: '되돌리기' }).click();

// 고객 표: 줄에서 바로 삭제, 여러 개 고르기
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
await page.getByRole('button', { name: '목록으로 보기' }).click();
const petsBefore = await page.locator('.pet-list .dt-row').count();
ok((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, 'PC 고객 표: 가로 넘침 없음');
await page.locator('.pet-list .dt-row').nth(1).hover();
await page.locator('.pet-list .dt-row').nth(1).getByRole('button', { name: /삭제$/ }).click();
ok((await page.locator('.pet-list .dt-row').count()) === petsBefore - 1, '고객 표: 줄에서 한 번에 삭제');
await page.getByRole('button', { name: '되돌리기' }).click();
await page.locator('.pet-list .dt-check input').nth(0).check();
await page.locator('.pet-list .dt-check input').nth(2).check();
await page.locator('.bulk-bar').waitFor();
await shot('d-pets-table');
await page.locator('.bulk-bar').getByRole('button', { name: '삭제' }).click();
ok((await page.locator('.pet-list .dt-row').count()) === petsBefore - 2, '고객 표: 여러 마리 골라 한 번에 삭제');
await page.getByRole('button', { name: '되돌리기' }).click();
ok((await page.locator('.pet-list .dt-row').count()) === petsBefore, '여러 마리 삭제도 되돌리기');
await page.locator('.pet-list .row-link').first().click();
await page.locator('.peek').waitFor();
ok(await page.locator('.peek').getByRole('link', { name: '미용 예약' }).isVisible(), '고객 옆 패널: 예약·연락·삭제가 한자리에');
await shot('d-peek-pet');
await page.keyboard.press('Escape');
await page.getByRole('button', { name: '사진 카드로 보기' }).click();

// 폰: 카드를 누르면 아래에서 올라오는 패널, 거기서 바로 삭제
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
const cardsBefore = await page.locator('.pet-card').count();
await page.locator('.pet-card-link').nth(1).click();
await page.locator('.peek').waitFor();
await shot('m-peek-pet');
await page.locator('.peek').getByRole('button', { name: '삭제' }).click();
ok((await page.locator('.pet-card').count()) === cardsBefore - 1, '폰: 카드 → 삭제, 두 번 누르면 끝');
await page.getByRole('button', { name: '되돌리기' }).click();
for (const p of ['/pets', '/calendar', '/']) {
  await page.goto(base + p);
  await page.waitForLoadState('networkidle');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 0, `폰 ${p}: 가로 넘침 ${over}`);
}
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(base + '/settings?tab=look');
await page.getByRole('tab', { name: '어둡게' }).click();
await page.goto(base + '/calendar');
await page.locator('.event').first().waitFor();
await page.locator('.event').first().click();
await page.locator('.peek').waitFor();
await shot('d-dark-peek');
await page.goto(base + '/settings?tab=look');
await page.getByRole('tab', { name: '밝게' }).click();


// 16. 7차: 통합 관리자
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(base + '/admin/settings');
await page.getByRole('button', { name: '시연용 가게 넣기' }).waitFor();
await page.getByRole('button', { name: '시연용 가게 넣기' }).click();
await page.goto(base + '/admin');
await page.locator('.stat').first().waitFor();
ok((await page.locator('.stat').count()) === 6, '관리자: 한눈에 보기 통계 6칸');
const mrrText = await page.locator('.stat-value').first().innerText();
ok(mrrText === '$56', '관리자: 월 반복 매출 = Pro 19×2 + Starter 9×2 = $56 (화면: ' + mrrText + ')');
await shot('a-home');

await page.goto(base + '/admin/shops');
await page.locator('.data-table').waitFor();
ok((await page.locator('.data-table li.dt-row').count()) === 9, '관리자: 가게 9곳(이 기기 1 + 시연 8)');
ok(await page.locator('li.dt-row', { hasText: '이 기기' }).getByText('멍멍살롱').isVisible(), '관리자: 이 기기의 가게는 실제 가게 이름으로');
await page.getByRole('button', { name: /^미납/ }).click();
ok((await page.locator('.data-table li.dt-row').count()) === 1, '관리자: 상태로 걸러 보기');
await page.getByRole('button', { name: /^미납/ }).click();

// 줄에서 바로 삭제하고 되돌리기
await page.getByRole('button', { name: 'Wag Studio 삭제' }).click();
ok((await page.locator('.data-table li.dt-row').count()) === 8, '관리자: 가게 줄에서 바로 삭제');
await page.getByRole('button', { name: '되돌리기' }).click();
ok((await page.locator('.data-table li.dt-row').count()) === 9, '관리자: 삭제 되돌리기');

// 가게 자세히 패널
await page.locator('li.dt-row', { hasText: 'Bark Avenue' }).locator('.row-link').click();
await page.locator('.peek').waitFor();
await page.waitForTimeout(350);
await shot('a-shop-panel');
await page.locator('.peek').getByRole('button', { name: '유료로 전환' }).click();
ok(await page.locator('li.dt-row', { hasText: 'Bark Avenue' }).locator('.pill').getByText('이용 중').isVisible(), '관리자: 체험 → 유료 전환');
await page.locator('.peek').getByRole('button', { name: /결제 기록$/ }).click();
ok(await page.locator('.peek').getByText('결제됨').isVisible(), '관리자: 결제 기록 추가');
await page.locator('.peek').getByRole('button', { name: '닫기' }).click();

// 이 기기의 가게 요금제를 바꾸면 가게 화면 메뉴가 바뀜
await page.locator('li.dt-row', { hasText: '이 기기' }).locator('.row-link').click();
await page.locator('.peek').getByRole('button', { name: '유료로 전환' }).click();
await page.locator('.peek select').selectOption({ label: 'Starter · $9' });
await page.goto(base + '/');
await page.locator('.bento').waitFor();
ok((await page.locator('.sidebar').getByRole('link', { name: '보고서' }).count()) === 0 && (await page.locator('.sidebar').getByRole('link', { name: '호텔' }).count()) === 1, '요금제에 없는 메뉴는 가게 화면에서 사라짐');
await page.goto(base + '/reports');
await page.locator('.page').waitFor();
ok(await page.getByText('지금 요금제에는 없는 기능이에요').isVisible(), '주소로 직접 들어와도 막힘');
await shot('a-locked');
await page.goto(base + '/admin/shops');
await page.locator('li.dt-row', { hasText: '이 기기' }).locator('.row-link').click();
await page.locator('.peek').getByRole('button', { name: '보고서' }).click();
await page.goto(base + '/reports');
await page.locator('.bar').first().waitFor();
ok((await page.locator('.stat').count()) === 6, '가게 하나만 따로 기능을 켜 줄 수 있음');

// 공지
await page.goto(base + '/admin/announcements');
await page.getByRole('button', { name: '공지 쓰기' }).click();
await page.getByLabel('제목').fill('12월 1일 점검 안내');
await page.getByLabel('내용').fill('새벽 2시부터 30분 동안 잠시 멈춰요.');
await page.getByRole('button', { name: '저장', exact: true }).click();
await page.goto(base + '/');
await page.locator('.bento').waitFor();
ok(await page.locator('.announce', { hasText: '12월 1일 점검 안내' }).isVisible(), '관리자 공지가 가게 홈에 뜸');
await shot('a-announce');
await page.locator('.announce', { hasText: '12월 1일 점검 안내' }).getByRole('button', { name: '공지 닫기' }).click();
ok((await page.locator('.announce', { hasText: '12월 1일 점검 안내' }).count()) === 0, '가게에서 공지 닫기');

// 문의: 가게 → 관리자 → 답 → 가게
await page.goto(base + '/settings?tab=plan');
await page.getByLabel('제목').fill('엑셀로 고객을 넣을 수 있나요');
await page.getByRole('button', { name: '문의 보내기' }).click();
await page.goto(base + '/admin/support');
await page.locator('.card', { hasText: '엑셀로 고객을 넣을 수 있나요' }).getByLabel('답하기').fill('설정의 고객 한꺼번에 넣기를 써 보세요.');
await page.locator('.card', { hasText: '엑셀로 고객을 넣을 수 있나요' }).getByRole('button', { name: '답 보내기' }).click();
await page.goto(base + '/settings?tab=plan');
await page.getByText('문의하기').waitFor();
await page.waitForTimeout(300);
ok(await page.getByText('설정의 고객 한꺼번에 넣기를 써 보세요.').isVisible(), '문의: 가게에서 보내고 관리자가 답하면 가게에 보임');

// 요금제, 결제, 활동 기록
await page.goto(base + '/admin/plans');
await page.locator('.plan-grid').waitFor();
ok((await page.locator('.plan-grid .card').count()) === 2, '관리자: 요금제 2개');
await shot('a-plans');
await page.goto(base + '/admin/billing');
await page.locator('.data-table').waitFor();
const paidBefore = await page.getByRole('button', { name: '환불로' }).count();
await page.getByRole('button', { name: '환불로' }).first().click();
ok((await page.getByRole('button', { name: '환불로' }).count()) === paidBefore - 1, '관리자: 결제를 환불로 표시');
await page.goto(base + '/admin/audit');
await page.locator('.table').waitFor();
ok((await page.locator('.table .tr').count()) >= 8, '관리자: 한 일이 활동 기록에 남음');
await shot('a-audit');

for (const [w, h] of [[1440, 900], [390, 844]]) {
  await page.setViewportSize({ width: w, height: h });
  for (const p of ['/admin', '/admin/shops', '/admin/plans', '/admin/billing', '/admin/support', '/admin/announcements', '/admin/audit', '/admin/settings']) {
    await page.goto(base + p);
    await page.waitForLoadState('networkidle');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `관리자 ${w}px ${p}: 가로 넘침 ${over}`);
  }
}
await shot('a-m-settings');
await page.goto(base + '/admin/shops');
await page.locator('.data-table').waitFor();
await shot('a-m-shops', true);


// 17. 8차: 지난번처럼, 빈 시간 찾기, 입력 자동 정리, 한눈 표시, 서버가 필요한 화면
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(base + '/pets/new');
await page.getByLabel('이름', { exact: true }).waitFor();
await page.getByLabel('전화번호').first().fill('01055556666');
ok((await page.getByLabel('전화번호').first().inputValue()) === '010-5555-6666', '전화번호를 치면 자동으로 끊어 줌');
await page.getByLabel('몸무게').fill('18kg');
ok((await page.getByRole('button', { name: 'L', exact: true }).getAttribute('aria-pressed')) === 'true', '몸무게 18kg → 크기 L 자동 선택');
await page.getByRole('button', { name: 'S', exact: true }).click();
await page.getByLabel('몸무게').fill('30kg');
ok((await page.getByRole('button', { name: 'S', exact: true }).getAttribute('aria-pressed')) === 'true', '크기를 직접 고른 뒤에는 몸무게가 바꾸지 않음');
ok((await page.locator('#breed-list option').count()) >= 20, '품종 자동완성 목록');

// 한눈 표시
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
ok((await page.locator('.tag-new').count()) >= 1 && (await page.locator('.tag-bad').count()) >= 1, '고객 카드에 첫 방문·노쇼 표시');
await shot('d-pets-badges');

// 지난번처럼: 미용을 끝낸 적 있는 고객
await page.goto(petUrl);
await page.locator('.pet-top').waitFor();
await page.goto(base + `/visits/new?pet=${petUrl.split('/').pop()}&kind=groom`);
await page.locator('.again').waitFor();
ok((await page.locator('.total strong').innerText()) === '0원', '새 예약은 서비스가 비어 있음');
await page.locator('.again').click();
ok((await page.locator('.total strong').innerText()) === '60,000원', '지난번처럼: 한 번 눌러 지난 서비스(60,000원)가 채워짐');
await page.goto(base + `/visits/new?pet=${petUrl.split('/').pop()}&kind=groom&repeat=1`);
await page.locator('.total').waitFor();
ok((await page.locator('.total strong').innerText()) === '60,000원', '고객 패널의 "지난번처럼 예약"으로 들어오면 미리 채워져 있음');

// 빈 시간 찾기
await page.getByRole('button', { name: '빈 시간 찾기' }).click();
await page.locator('.slot-list .chip-btn').first().waitFor();
ok((await page.locator('.slot-list .chip-btn').count()) === 8, '빈 시간 8개를 빠른 순서로 보여 줌');
await page.locator('.slot-list .chip-btn').nth(2).click();
ok((await page.locator('.notice', { hasText: '같은 시간에 다른 예약' }).count()) === 0, '빈 시간으로 고르면 겹침 경고가 없음');
await shot('d-find-slots');

// 서버가 필요한 화면들
await page.goto(base + '/login');
await page.locator('.auth-card').waitFor();
ok(await page.getByLabel('비밀번호').isVisible() && (await page.locator('.pill-soon').count()) === 1, '로그인 화면(준비 중 표시)');
await shot('d-login');
await page.goto(base + '/admin/shops');
await page.locator('.data-table').waitFor();
await page.locator('li.dt-row', { hasText: '이 기기' }).locator('.row-link').click();
await page.locator('.peek select').selectOption({ label: 'Pro · $19' });
await page.goto(base + '/messages');
await page.getByRole('tab', { name: '자동 발송' }).click();
await page.getByRole('checkbox', { name: '예약 알림' }).check();
await page.reload();
await page.getByRole('tab', { name: '자동 발송' }).click();
ok(await page.getByRole('checkbox', { name: '예약 알림' }).isChecked(), '자동 발송 설정이 저장됨');
await page.goto(base + '/sales');
await page.getByRole('tab', { name: '결제 연동' }).click();
await page.getByRole('button', { name: '정액' }).click();
ok(await page.getByLabel('예약금 금액').isVisible(), '결제 연동: 예약금 방식 고르기');
await page.goto(base + '/staff');
await page.locator('.perm-table').waitFor();
ok((await page.locator('.perm-row').count()) === 8, '직원 권한 표');
await page.goto(base + '/settings?tab=data');
await page.getByText('클라우드 보관').waitFor();
ok(await page.getByText('클라우드 보관').isVisible() && await page.getByText('로그인하지 않았어요').isVisible(), '설정: 계정·클라우드 보관 카드');
await shot('d-settings', true);
await page.goto(base + '/admin/integrations');
await page.locator('.card').first().waitFor();
ok((await page.locator('.pill-soon').count()) === 6, '관리자: 바깥 서비스 연결 화면 6칸');
await shot('a-integrations');
for (const p of ['/login', '/admin/integrations', '/staff', '/settings', '/book']) {
  for (const w of [1440, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(base + p);
    await page.waitForLoadState('networkidle');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `${w}px ${p}: 가로 넘침 ${over}`);
  }
}
await page.goto(base + '/book');
await page.locator('.public').waitFor();
await shot('m-book', true);


// 18. 9차: 사진첩, 하루 마감, 가족 한 번에 예약, 단축키, 설치 카드
await page.setViewportSize({ width: 1440, height: 900 });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// 사진첩: 방문에 미용 전·후 사진을 넣으면 고객의 사진첩에 날짜별로 모인다
await page.goto(visitUrl);
await page.locator('.form').waitFor();
await page.locator('.photo-add input').nth(0).setInputFiles({ name: 'before.png', mimeType: 'image/png', buffer: PNG });
await page.locator('.photo-add input').nth(1).setInputFiles({ name: 'after.png', mimeType: 'image/png', buffer: PNG });
await page.locator('.photo-cell img').nth(1).waitFor();
await page.getByRole('button', { name: '저장', exact: true }).click();
await page.locator('.toast', { hasText: '저장했어요' }).waitFor();
await page.waitForTimeout(400); // 저장이 기기에 적힐 시간
await page.goto(petUrl);
await page.getByRole('tab', { name: '사진첩' }).click();
await page.locator('.album').waitFor();
ok((await page.locator('.album > li').count()) === 1 && (await page.locator('.album-photo').count()) === 2, '사진첩: 미용 전·후 사진이 날짜별로 모임');
await page.locator('.album-photo').first().click();
ok(await page.locator('.modal .album-full').isVisible(), '사진첩: 누르면 크게 보임');
await shot('d-album');
await page.keyboard.press('Escape');

// 하루 마감
await page.goto(base + '/sales');
await page.getByRole('tab', { name: '하루 마감' }).click();
await page.locator('.closing').waitFor();
const closing = await page.locator('.closing').innerText();
ok((await page.locator('.closing .stat').count()) === 4 && closing.includes('수단별로 받은 돈') && closing.includes('카드'), '하루 마감: 매출·받은 돈·못 받은 돈과 수단별 합계');
ok((await page.locator('.closing .list .row').count()) >= 1, '하루 마감: 오늘 끝난 방문 목록');
await shot('d-closing');

// 한 가족 여러 마리 한 번에 예약 (초코와 라떼는 같은 가족)
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
await page.getByRole('searchbox').fill('라떼');
await page.locator('.pet-card-link').first().click();
await page.locator('.peek').waitFor();
const latteBefore = await page.locator('.peek .list .row').count();
await page.keyboard.press('Escape');
await page.getByRole('searchbox').fill('초코');
await page.locator('.pet-card', { hasText: '푸들' }).locator('.pet-card-link').click();
await page.locator('.peek').getByRole('link', { name: '미용 예약', exact: true }).click();
await page.locator('.together').waitFor();
await page.locator('.together').getByRole('button', { name: '라떼' }).click();
await page.getByRole('button', { name: /^목욕/ }).click();
await page.getByRole('button', { name: '빈 시간 찾기' }).click();
await page.locator('.slot-list .chip-btn').last().click();
await page.getByRole('button', { name: '예약 저장' }).click();
await page.waitForURL(/\/visits\/[0-9a-f-]+$/);
await page.goto(base + '/pets');
await page.locator('.pet-items').waitFor();
await page.getByRole('searchbox').fill('라떼');
await page.locator('.pet-card-link').first().click();
await page.locator('.peek').waitFor();
ok((await page.locator('.peek .list .row').count()) === latteBefore + 1, '가족 한 번에 예약: 초코를 잡으면서 라떼도 같이 잡힘');
await page.keyboard.press('Escape');

// 단축키
await page.goto(base + '/');
await page.locator('.bento').waitFor();
await page.keyboard.press('s');
await page.waitForURL(base + '/calendar');
await page.locator('.timegrid').waitFor();
await page.keyboard.press('m');
ok(await page.locator('.month').isVisible(), '단축키: S로 일정, M으로 월 보기');
const monthTitle = await page.locator('.cal-nav strong').innerText();
await page.keyboard.press('ArrowRight');
ok((await page.locator('.cal-nav strong').innerText()) !== monthTitle, '단축키: 화살표로 다음 달');
await page.keyboard.press('t');
await page.keyboard.press('?');
await page.locator('.shortcut-list').waitFor();
ok((await page.locator('.shortcut-list > div').count()) === 11, '단축키: ?로 안내 창');
await shot('d-shortcuts');
await page.keyboard.press('Escape');
await page.keyboard.press('p');
await page.waitForURL(base + '/pets');
await page.getByRole('searchbox').click();
await page.keyboard.type('n');
ok(page.url() === base + '/pets' && (await page.getByRole('searchbox').inputValue()) === 'n', '단축키: 글자를 치는 중에는 먹지 않음');
await page.goto(base + '/settings?tab=look');
await page.getByText('앱처럼 쓰기').waitFor();
ok(await page.getByText('홈 화면 설치').isVisible(), '설정: 앱처럼 쓰기 카드');
await page.goto(petUrl);
await page.getByRole('tab', { name: '사진첩' }).click();
for (const w of [1440, 390]) {
  await page.setViewportSize({ width: w, height: 900 });
  for (const p of ['/sales']) {
    await page.goto(base + p);
    await page.getByRole('tab', { name: '하루 마감' }).click();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 0, `${w}px 하루 마감: 가로 넘침 ${over}`);
  }
}

ok(errors.length === 0, `콘솔 오류 없음 ${errors.slice(0, 3).join(' | ')}`);
await browser.close();
