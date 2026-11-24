/*
 * 전화번호를 나라 번호가 붙은 국제 표기(E.164)로 바꾼다. 발송 업체는 나라가 달라도 이 모양 하나만 받게 한다.
 * 예: 한국 010-1234-5678 → +821012345678, 미국 (415) 555-0100 → +14155550100
 */

/** 나라 번호와, 국내 번호 앞에 붙는 0을 떼는지 */
const RULES: Record<string, { code: string; trunk0: boolean }> = {
  KR: { code: '82', trunk0: true },
  US: { code: '1', trunk0: false },
  CA: { code: '1', trunk0: false },
  GB: { code: '44', trunk0: true },
  AU: { code: '61', trunk0: true },
  NZ: { code: '64', trunk0: true },
  DE: { code: '49', trunk0: true },
  FR: { code: '33', trunk0: true },
  JP: { code: '81', trunk0: true },
};

/** 바꿀 수 없으면 빈 글자를 돌려준다(모르는 나라, 너무 짧거나 긴 번호). */
export function toE164(phone: string, country: string): string {
  const raw = phone.trim();
  const digits = raw.replace(/\D/g, '');
  const ok = (n: string) => (n.length >= 8 && n.length <= 15 ? `+${n}` : '');
  if (raw.startsWith('+')) return ok(digits);
  if (raw.startsWith('00')) return ok(digits.slice(2));
  const rule = RULES[country];
  if (!rule) return '';
  if (digits.startsWith(rule.code) && digits.length > 10 && !rule.trunk0) return ok(digits); // 1 415 555 0100
  return ok(rule.code + (rule.trunk0 ? digits.replace(/^0/, '') : digits));
}
