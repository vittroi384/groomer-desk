/*
 * 바깥 서비스를 끼우는 단 한 곳. 앱이 뜰 때 한 번 불린다.
 *
 * 지금은 아무것도 끼우지 않는다(서버가 없다). 업체를 정하면 ports.ts 모양에 맞춘 구현을 만들어 여기서 끼운다.
 *
 *   plug('cardPay', somePay({ endpoint: '/api/pay' }));
 *   plug('messenger', someSms({ endpoint: '/api/sms' }));
 *   plug('billing', someBilling({ endpoint: '/api/billing' }));
 *   plug('auth', someAuth({ ... }));
 *   plug('backend', someBackend({ ... }));   // 로그인한 뒤 data/sync.ts 의 connect 에 넘긴다
 *
 * 끼우면 화면의 "준비 중" 표시가 사라지고 버튼이 실제로 동작한다. 화면 코드는 고칠 필요가 없다.
 */
export function setupServices(): void {
  // 연결한 서비스 없음
}
