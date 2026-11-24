/*
 * 바깥 서비스를 쓰는 일의 순서를 한곳에 둔다.
 * 서비스가 끼워져 있으면 그쪽으로 보내고, 없으면 손으로 적는 방식으로 끝낸다.
 * 여기 함수들은 저장을 직접 하지 않고 "무엇을 저장할지"를 돌려준다(화면이 저장한다). 그래서 가짜 서비스로 시험할 수 있다.
 */
import { smsBalance, spendSms, topUpSms } from '../admin/logic';
import type { Platform } from '../admin/model';
import type { PayMethod, Payment } from '../types';
import { toE164 } from './phone';
import type { Billing, CardPay, Channel, Messenger } from './ports';

/* ───────── 손님에게 돈 받기 ───────── */

export type CollectRequest = {
  id: string;
  visitId: string;
  familyId: string;
  amount: number;
  method: PayMethod;
  kind: 'deposit' | 'payment';
  at: string;
  memo: string;
  /** 결제창·명세서에 보일 이름 */
  title: string;
  currency: 'KRW' | 'USD';
  customerPhone?: string;
};
export type CollectResult = { ok: true; payment: Payment } | { ok: false; reason: 'cancelled' | 'failed'; detail: string };

/**
 * 돈을 받는다. 카드이고 결제 서비스가 끼워져 있으면 실제로 결제하고, 아니면 받은 것으로 적기만 한다.
 * 실제로 결제한 기록에는 업체 이름과 거래 번호가 남는다.
 */
export async function collect(cardPay: CardPay | null, req: CollectRequest): Promise<CollectResult> {
  const { title, currency, customerPhone, ...record } = req;
  if (req.method !== 'card' || !cardPay) return { ok: true, payment: record };
  const res = await cardPay.charge({ orderId: req.id, amount: req.amount, currency, title, customerPhone });
  if (res.status === 'paid') return { ok: true, payment: { ...record, provider: cardPay.name, ref: res.ref } };
  return { ok: false, reason: res.status, detail: res.status === 'failed' ? res.reason : '' };
}

export type UndoResult = { ok: true; remove: true } | { ok: true; remove: false; refund: Payment } | { ok: false; detail: string };

/**
 * 받은 돈을 되돌린다.
 * 손으로 적은 기록은 지우면 끝이다. 실제로 결제한 기록은 업체에 환불을 넣고, 지우지 않고 환불 기록을 한 줄 더한다.
 */
export async function undoPayment(cardPay: CardPay | null, payment: Payment, id: string, at: string): Promise<UndoResult> {
  if (!payment.ref) return { ok: true, remove: true };
  if (!cardPay) return { ok: false, detail: 'no-provider' };
  const res = await cardPay.refund(payment.ref, payment.amount);
  if (res.status === 'failed') return { ok: false, detail: res.reason };
  return { ok: true, remove: false, refund: { ...payment, id, kind: 'refund', at, memo: payment.id, ref: res.ref } };
}

/* ───────── 메시지 보내기 ───────── */

export type TextResult =
  | { status: 'manual' } // 발송 서비스가 없거나 그 길을 지원하지 않는다: 폰의 문자 앱으로 보낸다
  | { status: 'bad-number' }
  | { status: 'no-credit'; need: number; left: number }
  | { status: 'sent'; ref: string; parts: number; platform: Platform }
  | { status: 'failed'; detail: string };

export type TextOrder = { channel?: Channel; to: string; body: string; subject?: string; senderName: string };

/**
 * 메시지를 보낸다. 전화 길은 가게 나라 기준으로 국제 표기로 바꿔 넘긴다.
 * 남은 건수를 먼저 보고, 보낸 뒤에 건수를 뺀다(기본 건수 먼저, 넘는 만큼은 충전분). 이메일처럼 건수를 세지 않는 길은 빼지 않는다.
 */
export async function sendText(messenger: Messenger | null, platform: Platform, tenantId: string, order: TextOrder): Promise<TextResult> {
  const channel = order.channel ?? 'sms';
  if (!messenger || !messenger.channels.includes(channel)) return { status: 'manual' };
  const tenant = platform.tenants.find((t) => t.id === tenantId);
  const to = channel === 'email' ? order.to.trim() : toE164(order.to, tenant?.country ?? '');
  if (!to) return { status: 'bad-number' };
  const parts = Math.max(0, messenger.parts(order.body, channel));
  const left = tenant ? smsBalance(platform, tenant).left : 0;
  if (left < parts) return { status: 'no-credit', need: parts, left };
  const res = await messenger.send({ channel, to, body: order.body, subject: order.subject, senderName: order.senderName });
  if (res.status === 'failed') return { status: 'failed', detail: res.reason };
  return { status: 'sent', ref: res.ref, parts, platform: parts > 0 ? (spendSms(platform, tenantId, parts) ?? platform) : platform };
}

/* ───────── 우리에게 내는 돈 ───────── */

export type BuyResult = { status: 'unavailable' } | { status: 'paid'; platform: Platform } | { status: 'cancelled' } | { status: 'failed'; detail: string };

/** 문자 한 묶음을 산다. 결제가 끝나야 건수가 늘고 결제 기록이 남는다. */
export async function buySmsPack(billing: Billing | null, platform: Platform, tenantId: string, id: string, at: string): Promise<BuyResult> {
  if (!billing) return { status: 'unavailable' };
  const { smsPackSize, smsPackPrice } = platform.settings;
  const res = await billing.checkout({ orderId: id, tenantId, item: { kind: 'sms-pack', size: smsPackSize }, amount: smsPackPrice, currency: 'USD' });
  if (res.status === 'paid') return { status: 'paid', platform: topUpSms(platform, tenantId, id, at) };
  return res.status === 'cancelled' ? { status: 'cancelled' } : { status: 'failed', detail: res.reason };
}
