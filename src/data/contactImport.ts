import { newId, type Contact, type Db } from '../types';
import { savePet } from './actions';
import { formatPhone } from './assist';
import { blankPet } from './defaults';

/*
 * 폰 연락처를 고객으로 옮긴다.
 * 미용사는 보통 "초코 엄마", "초코 아빠"처럼 저장해 두므로,
 * 이름 끝의 관계(엄마·아빠·딸…)를 떼어 같은 강아지끼리 한 가족으로 묶는다.
 */

export type RawContact = { name: string; phones: string[] };
export type ImportGroup = { petName: string; contacts: { label: string; phone: string }[] };

const RELATIONS = ['엄마', '아빠', '딸', '아들', '언니', '누나', '오빠', '형', '할머니', '할아버지', '이모', '삼촌', '보호자', '맘', 'mom', 'mum', 'dad', 'owner', 'daughter', 'son', 'sister', 'brother', 'grandma', 'grandpa'];

/** "초코 엄마", "초코엄마", "초코네 아빠", "Coco mom"에서 강아지 이름(초코)과 관계(엄마)를 나눈다. */
export function splitName(raw: string): { pet: string; label: string } {
  const name = raw.trim().replace(/\s+/g, ' ');
  const lower = name.toLowerCase();
  for (const rel of RELATIONS) {
    if (lower.length > rel.length && lower.endsWith(rel)) {
      const head = name.slice(0, name.length - rel.length);
      // 영어는 띄어 쓴 경우만 관계로 본다("Jason"의 son을 떼지 않게).
      if (/[a-z]/.test(rel) && !head.endsWith(' ')) continue;
      const pet = head.trim().replace(/네$/, '').trim();
      if (pet) return { pet, label: name.slice(name.length - rel.length) };
    }
  }
  return { pet: name, label: '' };
}

const digits = (phone: string) => phone.replace(/\D/g, '');

/** 같은 강아지 이름끼리 묶는다. 같은 번호는 한 번만 넣는다. */
export function groupContacts(raw: RawContact[]): ImportGroup[] {
  const groups = new Map<string, ImportGroup>();
  for (const c of raw) {
    const { pet, label } = splitName(c.name);
    if (!pet) continue;
    const key = pet.toLowerCase();
    const group = groups.get(key) ?? { petName: pet, contacts: [] };
    for (const phone of c.phones) {
      if (digits(phone) && !group.contacts.some((x) => digits(x.phone) === digits(phone))) group.contacts.push({ label, phone: formatPhone(phone) });
    }
    groups.set(key, group);
  }
  return [...groups.values()];
}

const decodeQp = (text: string): string => {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(text.slice(i + 1, i + 3))) {
      bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...new TextEncoder().encode(text[i]));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
};

/** 연락처 파일(.vcf)을 읽는다. 옛 안드로이드가 쓰는 QUOTED-PRINTABLE 한글도 푼다. */
export function parseVcf(text: string): RawContact[] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/=\n/g, '') // QUOTED-PRINTABLE 줄 이음
    .replace(/\n[ \t]/g, '') // 긴 줄 접힘
    .split('\n');
  const out: RawContact[] = [];
  let current: RawContact | null = null;
  let fallback = '';
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const head = line.slice(0, colon).toUpperCase();
    const field = head.split(';')[0].replace(/^ITEM\d+\./, '');
    const value = head.includes('QUOTED-PRINTABLE') ? decodeQp(line.slice(colon + 1)) : line.slice(colon + 1);
    if (field === 'BEGIN') {
      current = { name: '', phones: [] };
      fallback = '';
    } else if (field === 'FN' && current) current.name = value.trim();
    else if (field === 'N' && current) fallback = value.split(';').filter(Boolean).reverse().join(' ').trim();
    else if (field === 'TEL' && current) current.phones.push(value.trim());
    else if (field === 'END' && current) {
      if (!current.name) current.name = fallback;
      if (current.name && current.phones.length > 0) out.push(current);
      current = null;
    }
  }
  return out;
}

/** 묶음을 고객으로 넣는다. 번호가 전부 이미 등록돼 있는 묶음은 건너뛴다. */
export function importGroups(db: Db, groups: ImportGroup[], familyName: (pet: string) => string): { db: Db; added: number; skipped: number } {
  let next = db;
  let added = 0;
  let skipped = 0;
  for (const g of groups) {
    const known = new Set(next.contacts.map((c) => digits(c.phone)));
    if (g.contacts.length > 0 && g.contacts.every((c) => known.has(digits(c.phone)))) {
      skipped++;
      continue;
    }
    const familyId = newId();
    const contacts: Contact[] = g.contacts.map((c) => ({ id: newId(), familyId, label: c.label, name: '', phone: c.phone, emergency: false, pickupOk: true }));
    next = savePet(next, { id: familyId, name: familyName(g.petName), note: '', referral: '' }, contacts, { ...blankPet(familyId), name: g.petName });
    added++;
  }
  return { db: next, added, skipped };
}
