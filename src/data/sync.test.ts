import { describe, expect, it, vi } from 'vitest';

// 저장소(IndexedDB)는 브라우저에만 있으므로 여기서는 순수한 부분만 확인한다.
vi.mock('./store', () => ({ getDb: () => ({}), onDbChange: () => {}, readKey: async () => undefined, setDb: () => {}, writeKey: () => {} }));

import { groupContacts, importGroups, parseVcf, splitName } from './contactImport';
import { blankPet, blankVisit, emptyDb } from './defaults';
import { packPhotos, photoNames, unpackPhotos, type PhotoIndex } from './photoPack';
import { applyChanges, diffDb, type Backend, type Change } from './sync';

const AT = '2026-11-24T10:00:00.000Z';

/** 서버 흉내: 받은 순서대로 쌓아 두고, 번호 뒤의 것만 돌려준다. */
function fakeServer(): Backend & { log: Change[] } {
  const log: Change[] = [];
  return {
    log,
    push: async (_shop, changes) => void log.push(...changes),
    pull: async (_shop, cursor) => ({ changes: log.slice(Number(cursor || 0)), cursor: String(log.length) }),
  };
}

describe('서버에 올릴 변경 뽑기', () => {
  it('바뀐 건만 뽑는다: 더하기, 고치기, 지우기, 설정', () => {
    const a = emptyDb(true);
    const pet = { ...blankPet('f1'), id: 'p1', name: '초코' };
    const b = { ...a, pets: [pet] };
    expect(diffDb(a, b, AT)).toEqual([{ col: 'pets', id: 'p1', doc: pet, at: AT }]);

    const renamed = { ...pet, name: '초코2' };
    const c = { ...b, pets: [renamed], settings: { ...b.settings, shopName: '멍멍살롱' } };
    expect(diffDb(b, c, AT).map((x) => [x.col, x.id])).toEqual([
      ['settings', 'settings'],
      ['pets', 'p1'],
    ]);

    expect(diffDb(c, { ...c, pets: [] }, AT)).toEqual([{ col: 'pets', id: 'p1', doc: null, at: AT }]);
    expect(diffDb(c, c, AT)).toEqual([]);
  });

  it('두 기기가 서버를 거쳐 같은 자료가 된다', async () => {
    const server = fakeServer();
    const start = emptyDb(true);
    // 기기 A: 고객과 예약을 만든다
    const pet = { ...blankPet('f1'), id: 'p1', name: '초코' };
    const visit = blankVisit({ id: 'v1', petId: 'p1', startAt: '2026-11-25T10:00' });
    const a1 = { ...start, pets: [pet], visits: [visit] };
    await server.push('shop', diffDb(start, a1, AT));
    // 기기 B: 처음부터 받아 온 뒤 예약 시간을 옮기고 다른 고객을 더한다
    const first = await server.pull('shop', '');
    const b1 = applyChanges(start, first.changes);
    expect(b1.pets).toEqual(a1.pets);
    const b2 = { ...b1, visits: [{ ...visit, startAt: '2026-11-25T14:00' }], pets: [...b1.pets, { ...blankPet('f2'), id: 'p2', name: '라떼' }] };
    await server.push('shop', diffDb(b1, b2, AT));
    // 기기 A: 그 사이 초코를 지웠다 → 올리고, B의 변경을 받는다
    const a2 = { ...a1, pets: [] };
    const seen = String(diffDb(start, a1, AT).length);
    await server.push('shop', diffDb(a1, a2, AT));
    const aFinal = applyChanges(a2, (await server.pull('shop', seen)).changes);
    const bFinal = applyChanges(b2, (await server.pull('shop', first.cursor)).changes);
    expect(aFinal.pets.map((p) => p.id)).toEqual(['p2']);
    expect(aFinal.visits[0].startAt).toBe('2026-11-25T14:00');
    expect(bFinal.pets).toEqual(aFinal.pets);
    expect(bFinal.visits).toEqual(aFinal.visits);
  });
});

describe('연락처에서 고객 가져오기', () => {
  it('이름 끝의 관계를 떼어 강아지 이름을 찾는다', () => {
    expect(splitName('초코 엄마')).toEqual({ pet: '초코', label: '엄마' });
    expect(splitName('초코엄마')).toEqual({ pet: '초코', label: '엄마' });
    expect(splitName('초코네 아빠')).toEqual({ pet: '초코', label: '아빠' });
    expect(splitName('Coco Mom')).toEqual({ pet: 'Coco', label: 'Mom' });
    expect(splitName('Jason')).toEqual({ pet: 'Jason', label: '' });
    expect(splitName('엄마')).toEqual({ pet: '엄마', label: '' });
  });

  it('같은 강아지의 엄마·아빠·딸 번호를 한 가족으로 묶는다', () => {
    const groups = groupContacts([
      { name: '초코 엄마', phones: ['01012345678'] },
      { name: '초코 아빠', phones: ['010-2222-3333'] },
      { name: '초코 딸', phones: ['010 9999 0000', '01012345678'] },
      { name: '라떼', phones: ['01055556666'] },
    ]);
    expect(groups).toEqual([
      { petName: '초코', contacts: [{ label: '엄마', phone: '010-1234-5678' }, { label: '아빠', phone: '010-2222-3333' }, { label: '딸', phone: '010-9999-0000' }] },
      { petName: '라떼', contacts: [{ label: '', phone: '010-5555-6666' }] },
    ]);
    const first = importGroups(emptyDb(true), groups, (n) => `${n}네`);
    expect(first.added).toBe(2);
    expect(first.db.pets.map((p) => p.name)).toEqual(['초코', '라떼']);
    const choco = first.db.pets[0];
    expect(first.db.contacts.filter((c) => c.familyId === choco.familyId).map((c) => c.label)).toEqual(['엄마', '아빠', '딸']);
    // 다시 가져오면 이미 있는 번호는 건너뛴다
    const again = importGroups(first.db, groups, (n) => `${n}네`);
    expect([again.added, again.skipped]).toEqual([0, 2]);
  });

  it('연락처 파일(.vcf)을 읽는다: 여러 번호, 접힌 줄, 옛 방식 한글', () => {
    const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'N:엄마;초코;;;', 'FN:초코 엄마', 'TEL;TYPE=CELL:010-1234-5678', 'item1.TEL;type=pref:+82 10-2222-3333', 'END:VCARD', 'BEGIN:VCARD', 'VERSION:2.1', 'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=EB=9D=BC=EB=96=BC=', '=20=EC=95=84=EB=B9=A0', 'TEL;CELL:01055556666', 'END:VCARD', 'BEGIN:VCARD', 'FN:번호 없음', 'END:VCARD'].join('\r\n');
    expect(parseVcf(vcf)).toEqual([
      { name: '초코 엄마', phones: ['010-1234-5678', '+82 10-2222-3333'] },
      { name: '라떼 아빠', phones: ['01055556666'] },
    ]);
  });
});

describe('사진을 장부와 따로 저장', () => {
  const photo = (seed: string) => `data:image/jpeg;base64,${seed.repeat(600)}`;

  it('사진 자리에 표만 남기고, 같은 사진은 한 번만 쓴다', () => {
    const a = photo('A');
    const b = photo('B');
    const db = { pets: [{ id: 'p1', photoUrl: a }], visits: [{ id: 'v1', photos: [a, b], beforePhotos: [] as string[] }], settings: { logoUrl: '' } };
    const index: PhotoIndex = new Map();
    let n = 0;
    const first = packPhotos(db, index, () => `n${++n}`);
    expect([...first.fresh.keys()]).toEqual(['n1', 'n2']);
    expect(JSON.stringify(first.slim).length).toBeLessThan(300);
    expect(photoNames(first.slim)).toEqual(new Set(['n1', 'n2']));
    // 다시 저장하면 새로 쓸 사진이 없다
    const again = packPhotos({ ...db, pets: [{ id: 'p1', photoUrl: b }] }, index, () => `n${++n}`);
    expect(again.fresh.size).toBe(0);
    expect(again.used).toEqual(new Set(['n1', 'n2']));
    // 되돌리면 처음과 같다
    expect(unpackPhotos(first.slim, first.fresh)).toEqual(db);
  });

  it('잃어버린 사진은 목록에서 빠지고 한 칸짜리는 비워진다', () => {
    const a = photo('A');
    const b = photo('B');
    const { slim, fresh } = packPhotos({ pets: [{ id: 'p1', photoUrl: b }], visits: [{ id: 'v1', photos: [a, b] }] }, new Map(), (() => { let n = 0; return () => `n${++n}`; })());
    fresh.delete('n1'); // b가 사라졌다
    expect(unpackPhotos(slim, fresh)).toEqual({ pets: [{ id: 'p1', photoUrl: '' }], visits: [{ id: 'v1', photos: [a] }] });
  });
});
