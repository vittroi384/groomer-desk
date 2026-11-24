import { describe, expect, it } from 'vitest';
import { smsBalance } from '../admin/logic';
import { demoPlatform, emptyPlatform, LOCAL_TENANT, type Platform } from '../admin/model';
import type { Payment } from '../types';
import { buySmsPack, collect, sendText, undoPayment, type CollectRequest } from './flows';
import { toE164 } from './phone';
import type { Billing, CardPay, ChargeResult, Messenger } from './ports';

/* 가짜 업체: 부른 내용을 적어 두고, 정해 둔 결과를 돌려준다. */
const fakePay = (charge: ChargeResult, refundOk = true) => {
  const calls: unknown[] = [];
  const pay: CardPay = {
    name: 'fakepay',
    charge: async (req) => {
      calls.push(['charge', req]);
      return charge;
    },
    refund: async (ref, amount) => {
      calls.push(['refund', ref, amount]);
      return refundOk ? { status: 'refunded', ref: `re-${ref}` } : { status: 'failed', reason: 'declined' };
    },
  };
  return { pay, calls };
};
const req = (over: Partial<CollectRequest> = {}): CollectRequest => ({ id: 'p1', visitId: 'v1', familyId: 'f1', amount: 45000, method: 'card', kind: 'payment', at: '2026-11-24T10:00', memo: '', title: '초코', currency: 'KRW', ...over });
const platform = () => demoPlatform(emptyPlatform(), true);
const me = (p: Platform) => p.tenants.find((t) => t.id === LOCAL_TENANT)!;

describe('손님에게 돈 받기', () => {
  it('결제 서비스가 없으면 받은 것으로 적기만 한다', async () => {
    const res = await collect(null, req());
    expect(res).toEqual({ ok: true, payment: { id: 'p1', visitId: 'v1', familyId: 'f1', amount: 45000, method: 'card', kind: 'payment', at: '2026-11-24T10:00', memo: '' } });
  });

  it('현금·계좌이체는 결제 서비스가 있어도 부르지 않는다', async () => {
    const { pay, calls } = fakePay({ status: 'paid', ref: 'tx1' });
    const res = await collect(pay, req({ method: 'cash' }));
    expect(calls).toHaveLength(0);
    expect(res.ok && res.payment.ref).toBeUndefined();
  });

  it('카드는 실제로 결제하고 업체와 거래 번호를 남긴다', async () => {
    const { pay, calls } = fakePay({ status: 'paid', ref: 'tx1' });
    const res = await collect(pay, req());
    expect(calls).toEqual([['charge', { orderId: 'p1', amount: 45000, currency: 'KRW', title: '초코', customerPhone: undefined }]]);
    expect(res.ok && res.payment).toMatchObject({ id: 'p1', provider: 'fakepay', ref: 'tx1', amount: 45000 });
  });

  it('취소·실패하면 기록을 만들지 않는다', async () => {
    expect(await collect(fakePay({ status: 'cancelled' }).pay, req())).toEqual({ ok: false, reason: 'cancelled', detail: '' });
    expect(await collect(fakePay({ status: 'failed', reason: '한도 초과' }).pay, req())).toEqual({ ok: false, reason: 'failed', detail: '한도 초과' });
  });
});

describe('받은 돈 되돌리기', () => {
  const manual: Payment = { id: 'p1', visitId: 'v1', familyId: 'f1', amount: 45000, method: 'cash', kind: 'payment', at: '2026-11-24T10:00', memo: '' };
  const real: Payment = { ...manual, method: 'card', provider: 'fakepay', ref: 'tx1' };

  it('손으로 적은 기록은 지운다', async () => {
    expect(await undoPayment(null, manual, 'r1', '2026-11-24T11:00')).toEqual({ ok: true, remove: true });
  });

  it('실제로 결제한 기록은 환불을 넣고 환불 줄을 더한다', async () => {
    const { pay, calls } = fakePay({ status: 'paid', ref: 'tx1' });
    const res = await undoPayment(pay, real, 'r1', '2026-11-24T11:00');
    expect(calls).toEqual([['refund', 'tx1', 45000]]);
    expect(res).toMatchObject({ ok: true, remove: false, refund: { id: 'r1', kind: 'refund', amount: 45000, memo: 'p1', ref: 're-tx1', at: '2026-11-24T11:00' } });
  });

  it('환불이 실패하거나 결제 서비스가 빠져 있으면 기록을 건드리지 않는다', async () => {
    expect(await undoPayment(fakePay({ status: 'paid', ref: 'tx1' }, false).pay, real, 'r1', 'now')).toEqual({ ok: false, detail: 'declined' });
    expect(await undoPayment(null, real, 'r1', 'now')).toEqual({ ok: false, detail: 'no-provider' });
  });
});

describe('문자 보내기', () => {
  const sms = (parts = 1, ok = true) => {
    const sent: string[] = [];
    const m: Messenger = {
      name: 'fakesms',
      channels: ['sms', 'email'],
      parts: (_body, channel) => (channel === 'email' ? 0 : parts),
      send: async (r) => {
        if (!ok) return { status: 'failed', reason: '번호 오류' };
        sent.push(r.to);
        return { status: 'sent', ref: 'm1' };
      },
    };
    return { m, sent };
  };
  const text = { to: '010-0000-0000', body: '안녕하세요', senderName: '멍멍살롱' };

  it('발송 서비스가 없으면 폰의 문자 앱으로 보내게 한다', async () => {
    expect(await sendText(null, platform(), LOCAL_TENANT, text)).toEqual({ status: 'manual' });
  });

  it('보내고 나서 건수를 뺀다', async () => {
    const p = platform();
    const before = smsBalance(p, me(p));
    const { m, sent } = sms(2);
    const res = await sendText(m, p, LOCAL_TENANT, text);
    expect(sent).toEqual(['+821000000000']);
    if (res.status !== 'sent') throw new Error(res.status);
    expect(res.parts).toBe(2);
    expect(smsBalance(res.platform, me(res.platform)).left).toBe(before.left - 2);
  });

  it('남은 건수가 모자라면 보내지 않는다', async () => {
    const p = platform();
    const left = smsBalance(p, me(p)).left;
    const { m, sent } = sms(left + 1);
    expect(await sendText(m, p, LOCAL_TENANT, text)).toEqual({ status: 'no-credit', need: left + 1, left });
    expect(sent).toHaveLength(0);
  });

  it('가게 나라에 맞춰 국제 표기로 바꿔 보내고, 바꿀 수 없는 번호는 보내지 않는다', async () => {
    const us = platform();
    const usShop = { ...us, tenants: us.tenants.map((t) => (t.id === LOCAL_TENANT ? { ...t, country: 'US' } : t)) };
    const a = sms();
    await sendText(a.m, usShop, LOCAL_TENANT, { ...text, to: '(415) 555-0100' });
    expect(a.sent).toEqual(['+14155550100']);
    const b = sms();
    expect(await sendText(b.m, platform(), LOCAL_TENANT, { ...text, to: '123' })).toEqual({ status: 'bad-number' });
    expect(b.sent).toHaveLength(0);
  });

  it('이메일은 건수를 빼지 않고, 업체가 지원하지 않는 길은 손으로 보내게 한다', async () => {
    const p = platform();
    const { m, sent } = sms(1);
    const res = await sendText(m, p, LOCAL_TENANT, { ...text, channel: 'email', to: 'owner@example.com', subject: '예약 안내' });
    expect(sent).toEqual(['owner@example.com']);
    if (res.status !== 'sent') throw new Error(res.status);
    expect(smsBalance(res.platform, me(res.platform)).left).toBe(smsBalance(p, me(p)).left);
    expect(await sendText(m, p, LOCAL_TENANT, { ...text, channel: 'whatsapp' })).toEqual({ status: 'manual' });
  });

  it('발송이 실패하면 건수를 빼지 않는다', async () => {
    expect(await sendText(sms(1, false).m, platform(), LOCAL_TENANT, text)).toEqual({ status: 'failed', detail: '번호 오류' });
  });
});

describe('문자 충전 결제', () => {
  const billing = (result: Awaited<ReturnType<Billing['checkout']>>) => {
    const calls: unknown[] = [];
    const b: Billing = {
      name: 'fakebill',
      checkout: async (r) => {
        calls.push(r);
        return result;
      },
    };
    return { calls, b };
  };

  it('청구 서비스가 없으면 아무것도 바꾸지 않는다', async () => {
    expect(await buySmsPack(null, platform(), LOCAL_TENANT, 'i1', 'now')).toEqual({ status: 'unavailable' });
  });

  it('결제가 끝나야 건수가 늘고 결제 기록이 남는다', async () => {
    const p = platform();
    const { b, calls } = billing({ status: 'paid', ref: 'b1' });
    const res = await buySmsPack(b, p, LOCAL_TENANT, 'i1', '2026-11-24');
    expect(calls).toEqual([{ orderId: 'i1', tenantId: LOCAL_TENANT, item: { kind: 'sms-pack', size: p.settings.smsPackSize }, amount: p.settings.smsPackPrice, currency: 'USD' }]);
    if (res.status !== 'paid') throw new Error(res.status);
    expect(me(res.platform).smsCredits).toBe(me(p).smsCredits + p.settings.smsPackSize);
    expect(res.platform.invoices.at(-1)).toMatchObject({ id: 'i1', tenantId: LOCAL_TENANT, status: 'paid' });
  });

  it('취소·실패하면 건수가 그대로다', async () => {
    expect(await buySmsPack(billing({ status: 'cancelled' }).b, platform(), LOCAL_TENANT, 'i1', 'now')).toEqual({ status: 'cancelled' });
    expect(await buySmsPack(billing({ status: 'failed', reason: '카드 거절' }).b, platform(), LOCAL_TENANT, 'i1', 'now')).toEqual({ status: 'failed', detail: '카드 거절' });
  });
});

describe('전화번호 국제 표기', () => {
  it('나라별 국내 번호를 바꾼다', () => {
    expect(toE164('010-1234-5678', 'KR')).toBe('+821012345678');
    expect(toE164('(415) 555-0100', 'US')).toBe('+14155550100');
    expect(toE164('1 415 555 0100', 'US')).toBe('+14155550100');
    expect(toE164('07911 123456', 'GB')).toBe('+447911123456');
    expect(toE164('0412 345 678', 'AU')).toBe('+61412345678');
  });

  it('이미 나라 번호가 붙은 번호는 그대로 둔다', () => {
    expect(toE164('+44 7911 123456', 'KR')).toBe('+447911123456');
    expect(toE164('0044 7911 123456', 'KR')).toBe('+447911123456');
  });

  it('모르는 나라나 말이 안 되는 길이는 빈 글자', () => {
    expect(toE164('010-1234-5678', 'ZZ')).toBe('');
    expect(toE164('123', 'KR')).toBe('');
  });
});
