/*
 * 바깥 서비스를 끼우는 자리.
 *
 * 화면과 계산 코드는 여기 적힌 모양만 알고, 어느 업체를 쓰는지는 모른다.
 * 업체를 붙일 때는 이 모양에 맞는 객체를 하나 만들어 `setup.ts`에서 `plug`로 끼우면 된다.
 * 끼우지 않은 자리는 null이고, 그때 화면은 지금처럼 손으로 적는 방식이나 "준비 중"으로 동작한다.
 *
 * 자리는 다섯 개다.
 *  - cardPay   가게가 손님에게 받는 카드 결제(예약 결제·예약금·횟수권)
 *  - billing   가게가 우리에게 내는 돈(구독료·문자 충전)
 *  - messenger 문자·알림톡·왓츠앱·이메일 발송
 *  - auth      로그인·가입
 *  - backend   장부를 서버에 저장(모양은 data/sync.ts 의 Backend)
 *
 * 규칙
 *  - 실패는 던지지 않고 결과로 돌려준다(status). 화면이 이유를 보여 줄 수 있게.
 *  - 업체가 준 거래 번호(ref)는 그대로 돌려준다. 환불·대사에 쓴다.
 *  - 비밀 키는 브라우저에 두지 않는다. 구현은 우리 서버 주소를 부르는 얇은 함수여야 한다.
 */
import type { Backend } from '../data/sync';

export type Failed = { status: 'failed'; reason: string };
export type Cancelled = { status: 'cancelled' };

/* ───────── 가게가 손님에게 받는 카드 결제 ───────── */

export type ChargeRequest = {
  /** 우리 쪽 결제 기록의 id. 같은 id로 두 번 부르면 업체가 한 번만 받게 한다(중복 결제 방지). */
  orderId: string;
  amount: number;
  currency: 'KRW' | 'USD';
  /** 손님 명세서·결제창에 보일 이름 */
  title: string;
  customerPhone?: string;
};
export type ChargeResult = { status: 'paid'; ref: string } | Cancelled | Failed;

export type CardPay = {
  /** 업체 이름. 결제 기록에 남긴다. */
  name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
  /** ref로 받은 결제에서 amount만큼 돌려준다. */
  refund(ref: string, amount: number): Promise<{ status: 'refunded'; ref: string } | Failed>;
};

/* ───────── 가게가 우리에게 내는 돈 ───────── */

export type CheckoutItem = { kind: 'plan'; planId: string } | { kind: 'sms-pack'; size: number };
export type CheckoutRequest = { orderId: string; tenantId: string; item: CheckoutItem; amount: number; currency: 'USD' | 'KRW' };

export type Billing = {
  name: string;
  checkout(req: CheckoutRequest): Promise<{ status: 'paid'; ref: string } | Cancelled | Failed>;
};

/* ───────── 문자·알림톡·이메일 ───────── */

/**
 * 보내는 길. 나라마다 주로 쓰는 길이 다르다(한국: 문자·알림톡, 북미: 문자·이메일, 유럽·남미: 왓츠앱·이메일).
 * 길이 늘어도 화면과 흐름은 그대로고, 업체 구현이 지원하는 길만 `channels`에 적는다.
 */
export type Channel = 'sms' | 'kakao' | 'whatsapp' | 'email';

export type TextRequest = {
  channel: Channel;
  /** 전화 길은 나라 번호가 붙은 국제 표기(+821012345678), 이메일 길은 메일 주소 */
  to: string;
  body: string;
  /** 이메일 제목 */
  subject?: string;
  senderName: string;
};

export type Messenger = {
  name: string;
  channels: Channel[];
  /** 이 글이 몇 건으로 계산되는지(길면 여러 건, 건수를 세지 않는 길이면 0). 보내기 전에 남은 건수와 견준다. */
  parts(body: string, channel: Channel): number;
  send(req: TextRequest): Promise<{ status: 'sent'; ref: string } | Failed>;
};

/* ───────── 로그인 ───────── */

export type Session = { userId: string; email: string; shopId: string };

export type Auth = {
  name: string;
  session(): Session | null;
  signIn(email: string, password: string): Promise<{ status: 'ok'; session: Session } | Failed>;
  signUp(email: string, password: string, shopName: string): Promise<{ status: 'ok'; session: Session } | Failed>;
  resetPassword(email: string): Promise<{ status: 'ok' } | Failed>;
  signOut(): Promise<void>;
};

export type Services = {
  cardPay: CardPay | null;
  billing: Billing | null;
  messenger: Messenger | null;
  auth: Auth | null;
  backend: Backend | null;
};
