import { newId, type BookingRequest, type Contact, type Db, type Family, type Pet, type Visit } from '../types';
import { addDays, addMinutes, dayKey, minuteKey } from './calendar';
import { blankPet, blankVisit } from './defaults';
import { recurringDates } from './logic';

/* 여러 표를 한꺼번에 바꾸는 동작. 모두 Db를 받아 새 Db를 돌려준다. */

/** 가족·연락처·동물을 한 번에 저장. 목록에서 빠진 연락처는 지우고 방문에 적힌 그 사람도 비운다. */
export function savePet(db: Db, family: Family, contacts: Contact[], pet: Pet): Db {
  const keep = new Set(contacts.map((c) => c.id));
  const removed = new Set(db.contacts.filter((c) => c.familyId === family.id && !keep.has(c.id)).map((c) => c.id));
  const upsert = <T extends { id: string }>(list: T[], item: T) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);
  return {
    ...db,
    families: upsert(db.families, family),
    contacts: [...db.contacts.filter((c) => c.familyId !== family.id), ...contacts.map((c) => ({ ...c, familyId: family.id }))],
    pets: upsert(db.pets, { ...pet, familyId: family.id }),
    visits: db.visits.map((v) => ({
      ...v,
      dropoffContactId: removed.has(v.dropoffContactId) ? '' : v.dropoffContactId,
      pickupContactId: removed.has(v.pickupContactId) ? '' : v.pickupContactId,
    })),
  };
}

/** 동물과 딸린 기록을 지운다. 그 가족에 남은 동물이 없으면 가족·연락처도 지운다. */
export function deletePet(db: Db, petId: string): Db {
  const pet = db.pets.find((p) => p.id === petId);
  if (!pet) return db;
  const pets = db.pets.filter((p) => p.id !== petId);
  const familyGone = !pets.some((p) => p.familyId === pet.familyId);
  const visitIds = new Set(db.visits.filter((v) => v.petId === petId).map((v) => v.id));
  const next = deleteVisits(db, visitIds);
  return {
    ...next,
    pets,
    families: familyGone ? next.families.filter((f) => f.id !== pet.familyId) : next.families,
    contacts: familyGone ? next.contacts.filter((c) => c.familyId !== pet.familyId) : next.contacts,
    signatures: next.signatures.filter((s) => s.petId !== petId),
    waitlist: next.waitlist.filter((w) => w.petId !== petId),
    incidents: next.incidents.filter((i) => i.petId !== petId),
    messages: next.messages.filter((m) => m.petId !== petId),
    packageSales: familyGone ? next.packageSales.filter((s) => s.familyId !== pet.familyId) : next.packageSales,
    memberships: familyGone ? next.memberships.filter((m) => m.familyId !== pet.familyId) : next.memberships,
  };
}

export function deleteVisits(db: Db, ids: Set<string>): Db {
  // 방문에 넣었던 상품은 재고로 되돌린다.
  const back = new Map<string, number>();
  for (const v of db.visits) if (ids.has(v.id)) for (const l of v.productLines) back.set(l.productId, (back.get(l.productId) ?? 0) + l.qty);
  return {
    ...db,
    visits: db.visits.filter((v) => !ids.has(v.id)),
    updates: db.updates.filter((u) => !ids.has(u.visitId)),
    careLogs: db.careLogs.filter((c) => !ids.has(c.visitId)),
    payments: db.payments.filter((p) => !ids.has(p.visitId)),
    incidents: db.incidents.filter((i) => !ids.has(i.visitId)),
    products: db.products.map((p) => (back.has(p.id) ? { ...p, stock: p.stock + (back.get(p.id) ?? 0) } : p)),
  };
}

/** 방문 저장. 상품 수량이 바뀐 만큼 재고를 맞춘다. */
export function saveVisit(db: Db, visit: Visit): Db {
  const before = db.visits.find((v) => v.id === visit.id);
  const delta = new Map<string, number>();
  for (const l of before?.productLines ?? []) delta.set(l.productId, (delta.get(l.productId) ?? 0) + l.qty);
  for (const l of visit.productLines) delta.set(l.productId, (delta.get(l.productId) ?? 0) - l.qty);
  return {
    ...db,
    visits: before ? db.visits.map((v) => (v.id === visit.id ? visit : v)) : [...db.visits, visit],
    products: db.products.map((p) => (delta.get(p.id) ? { ...p, stock: p.stock + (delta.get(p.id) ?? 0) } : p)),
  };
}

/** 같은 내용으로 n주마다 count번 더 잡는다. */
export function addRecurring(db: Db, visit: Visit, everyWeeks: number, count: number): Db {
  const recurringId = visit.recurringId || newId();
  const span = visit.endAt ? new Date(visit.endAt).getTime() - new Date(visit.startAt).getTime() : 0;
  const copies = recurringDates(visit.startAt, everyWeeks, count).map((startAt) =>
    blankVisit({
      petId: visit.petId,
      kind: visit.kind,
      startAt,
      endAt: span ? minuteKey(new Date(new Date(startAt).getTime() + span)) : '',
      staffId: visit.staffId,
      serviceIds: visit.serviceIds,
      priceOverride: visit.priceOverride,
      note: visit.note,
      recurringId,
    }),
  );
  return { ...db, visits: [...db.visits.map((v) => (v.id === visit.id ? { ...v, recurringId } : v)), ...copies] };
}

/** 온라인 예약 요청을 받아들인다. 등록된 번호면 그 동물에, 아니면 새 가족·동물을 만들어 잡는다. */
export function approveRequest(db: Db, req: BookingRequest, defaultFamilyName: string): { db: Db; visitId: string } {
  const phone = req.phone.replace(/\D/g, '');
  const known = phone ? db.contacts.find((c) => c.phone.replace(/\D/g, '') === phone) : undefined;
  let next = db;
  let pet = known ? db.pets.find((p) => p.familyId === known.familyId && p.name === req.petName) ?? db.pets.find((p) => p.familyId === known.familyId) : undefined;
  if (!pet) {
    const family: Family = { id: known?.familyId ?? newId(), name: known ? (db.families.find((f) => f.id === known.familyId)?.name ?? '') : defaultFamilyName, note: '', referral: 'online' };
    const contacts: Contact[] = known
      ? db.contacts.filter((c) => c.familyId === family.id)
      : [{ id: newId(), familyId: family.id, label: '', name: req.ownerName, phone: req.phone, emergency: false, pickupOk: true }];
    pet = { ...blankPet(family.id), name: req.petName, breed: req.breed };
    next = savePet(next, family, contacts, pet);
  }
  // 손님이 서비스를 골랐으면 그 서비스와 걸리는 시간으로 잡는다.
  const service = next.services.find((x) => x.id === req.serviceId);
  const visit = blankVisit({
    petId: pet.id,
    kind: req.kind,
    startAt: req.wish,
    endAt: req.kind === 'groom' ? addMinutes(req.wish, service?.durationMin || 90) : '',
    serviceIds: service ? [service.id] : [],
    note: req.note,
  });
  return {
    db: { ...next, visits: [...next.visits, visit], requests: next.requests.map((r) => (r.id === req.id ? { ...r, status: 'approved' } : r)) },
    visitId: visit.id,
  };
}

/** 화면을 채워 볼 수 있는 시연용 자료. 오늘을 기준으로 지난 기록과 다가오는 예약을 만든다. */
const DEMO_PHOTOS = ['poodle', 'maltese', 'shiba', 'bichon', 'golden', 'pomeranian'];

export function demoData(db: Db, ko: boolean): Db {
  const today = dayKey(new Date());
  const at = (dayOffset: number, time: string) => `${addDays(today, dayOffset)}T${time}`;
  const groom = db.services.find((s) => s.kind === 'groom');
  const bath = db.services.filter((s) => s.kind === 'groom')[1] ?? groom;
  const board = db.services.find((s) => s.kind === 'board');
  const nail = db.services.find((s) => s.kind === 'addon');
  const staffId = newId();
  const names = ko
    ? [
        ['초코', '푸들', '초코네', 'S'],
        ['라떼', '말티즈', '초코네', 'S'],
        ['보리', '시바견', '보리네', 'M'],
        ['몽이', '비숑', '몽이네', 'S'],
        ['두부', '골든 리트리버', '두부네', 'L'],
        ['콩이', '포메라니안', '콩이네', 'S'],
      ]
    : [
        ['Coco', 'Poodle', 'The Kims', 'S'],
        ['Latte', 'Maltese', 'The Kims', 'S'],
        ['Bori', 'Shiba Inu', 'The Parks', 'M'],
        ['Mango', 'Bichon', 'The Lees', 'S'],
        ['Tofu', 'Golden Retriever', 'The Chois', 'L'],
        ['Bean', 'Pomeranian', 'The Jungs', 'S'],
      ];
  const labels = ko ? ['엄마', '아빠', '딸'] : ['Mom', 'Dad', 'Daughter'];
  let next: Db = { ...db, staff: [...db.staff, { id: staffId, name: ko ? '원장' : 'Owner', role: 'owner', commissionPct: 0, active: true }] };
  const famIds = new Map<string, string>();
  const pets: Pet[] = [];
  names.forEach(([name, breed, fam, size], i) => {
    const isNew = !famIds.has(fam);
    const familyId = famIds.get(fam) ?? newId();
    famIds.set(fam, familyId);
    const contacts: Contact[] = isNew
      ? labels.slice(0, 1 + (i % 3)).map((label, j) => ({ id: newId(), familyId, label, name: '', phone: `010-${1000 + i * 37}-${2000 + j * 1111 + i}`, emergency: j === 0, pickupOk: true }))
      : next.contacts.filter((c) => c.familyId === familyId);
    const pet: Pet = {
      ...blankPet(familyId),
      name,
      breed,
      size: size as Pet['size'],
      // 시연용 사진(public/demo, 저작권 표시 의무가 없는 사진만. 출처는 public/demo/SOURCES.md)
      photoUrl: `/demo/${DEMO_PHOTOS[i]}.jpg`,
      birthday: `${2019 + (i % 5)}-${String(((i * 5) % 12) + 1).padStart(2, '0')}-1${i}`,
      caution: i === 0 ? (ko ? '귀 만지면 싫어해요' : 'Dislikes ears being touched') : '',
      flags: i === 2 ? [ko ? '입질' : 'Nips'] : i === 4 ? [ko ? '겁 많음' : 'Anxious'] : [],
      vaccines: [{ id: newId(), name: ko ? '종합백신' : 'DHPP', expires: addDays(today, i === 3 ? 12 : 200 + i * 20) }],
      createdAt: new Date(`${addDays(today, -(i * 9 + 3))}T10:00`).toISOString(),
    };
    pets.push(pet);
    next = savePet(next, { id: familyId, name: fam, note: '', referral: i % 2 ? (ko ? '지인 소개' : 'Friend') : ko ? '인스타그램' : 'Instagram' }, contacts, pet);
  });

  const visits: Visit[] = [];
  const pay: Db['payments'] = [];
  const add = (p: Pet, v: Partial<Visit>, paid: boolean) => {
    const visit = blankVisit({ petId: p.id, staffId, ...v });
    visits.push(visit);
    if (paid) pay.push({ id: newId(), visitId: visit.id, familyId: p.familyId, amount: 0, method: visits.length % 2 ? 'card' : 'transfer', kind: 'payment', at: visit.startAt, memo: '' });
  };
  pets.forEach((p, i) => {
    // 지난 미용 2~3번
    [-42 - i, -7 - i * 2].forEach((d, j) =>
      add(p, { startAt: at(d, `${10 + (i % 6)}:00`), endAt: at(d, `${12 + (i % 6)}:00`), serviceIds: [(j ? bath : groom)?.id ?? '', ...(i % 2 ? [nail?.id ?? ''] : [])].filter(Boolean), checkedInAt: at(d, `${10 + (i % 6)}:00`), checkedOutAt: at(d, `${12 + (i % 6)}:00`), familyNote: ko ? '얌전히 잘했어요' : 'Was a very good pup today' }, !(i === 4 && j === 1)),
    );
  });
  add(pets[0], { startAt: at(0, '10:00'), endAt: at(0, '12:00'), serviceIds: [groom?.id ?? ''] }, false);
  add(pets[3], { startAt: at(0, '14:00'), endAt: at(0, '15:00'), serviceIds: [bath?.id ?? ''] }, false);
  add(pets[2], { startAt: at(1, '11:00'), endAt: at(1, '13:00'), serviceIds: [groom?.id ?? '', nail?.id ?? ''] }, false);
  add(pets[5], { startAt: at(3, '15:00'), endAt: at(3, '16:00'), serviceIds: [bath?.id ?? ''] }, false);
  add(pets[4], { kind: 'board', startAt: at(-1, '09:00'), endAt: at(2, '18:00'), serviceIds: [board?.id ?? ''], checkedInAt: at(-1, '09:10'), belongings: ko ? '사료, 담요, 리드줄' : 'Food, blanket, leash' }, false);
  add(pets[1], { kind: 'board', startAt: at(2, '10:00'), endAt: at(5, '18:00'), serviceIds: [board?.id ?? ''] }, false);
  add(pets[5], { startAt: at(-20, '13:00'), endAt: at(-20, '14:00'), serviceIds: [bath?.id ?? ''], status: 'noshow' }, false);

  next = { ...next, visits: [...next.visits, ...visits] };
  // 결제 금액은 방문 금액 그대로 채운다.
  const size = (v: Visit) => next.pets.find((p) => p.id === v.petId)?.size ?? 'S';
  next = {
    ...next,
    payments: [
      ...next.payments,
      ...pay.map((p) => {
        const v = visits.find((x) => x.id === p.visitId)!;
        return { ...p, amount: v.serviceIds.reduce((s, id) => s + (next.services.find((x) => x.id === id)?.prices[size(v)] ?? 0), 0) };
      }),
    ],
    products: [
      ...next.products,
      { id: newId(), name: ko ? '저자극 샴푸' : 'Gentle shampoo', price: ko ? 18000 : 18, stock: 7, lowAt: 3 },
      { id: newId(), name: ko ? '덴탈 껌' : 'Dental chews', price: ko ? 6000 : 6, stock: 2, lowAt: 3 },
    ],
    packages: groom ? [...next.packages, { id: newId(), name: ko ? '전체 미용 5회권' : 'Full groom × 5', serviceId: groom.id, count: 5, price: groom.prices.S * 4.5 }] : next.packages,
    requests: [
      ...next.requests,
      { id: newId(), at: new Date().toISOString(), petName: ko ? '구름' : 'Cloud', breed: ko ? '스피츠' : 'Spitz', ownerName: ko ? '이지은' : 'Jamie Lee', phone: '010-7777-1212', kind: 'groom', wish: at(4, '11:00'), note: ko ? '처음이에요. 가위컷 원해요.' : 'First visit. Scissor cut please.', status: 'new', intake: false },
    ],
    settings: { ...next.settings, shopName: next.settings.shopName || (ko ? '멍멍살롱' : 'Paws & Co.') },
  };
  return next;
}
