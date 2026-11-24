import { useSyncExternalStore } from 'react';
import { newId, type Col, type Db, type Settings } from '../types';
import { blankPet, blankVisit, defaultSettings, emptyDb } from './defaults';
import { packPhotos, PHOTO_KEY, photoNames, unpackPhotos, type PhotoIndex } from './photoPack';

/*
 * 자료는 통째로 메모리에 올려 두고, 바뀔 때마다 이 기기의 IndexedDB에 저장한다.
 * 서버 저장은 sync.ts가 맡는다: 바뀐 건만 뽑아 올리고, 다른 기기의 변경을 받아 합친다.
 */

const DB_NAME = 'groomer-desk';
const STORE = 'kv';
const KEY = 'db';
const OLD_KEY = 'groomer-desk:v1';

let db: Db = emptyDb();
const listeners = new Set<() => void>();

/*
 * 저장소 연결은 한 번 열어서 계속 쓴다.
 * 바뀔 때마다 연결을 새로 열면 그 사이에 화면이 닫히거나 새로고침될 때 방금 한 저장이 빠질 수 있다.
 * 열어 둔 연결에 바로 쓰고 곧바로 확정(commit)해서 그 틈을 없앤다.
 */
let conn: IDBDatabase | null = null;

function openConn(): Promise<IDBDatabase> {
  if (conn) return Promise.resolve(conn);
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      conn = open.result;
      resolve(conn);
    };
  });
}

export async function readKey<T>(key: string): Promise<T | undefined> {
  const db = await openConn();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

/** 여러 칸을 한 번에(전부 되거나 전부 안 되게) 쓰고 지운다. */
export function writeMany(puts: [string, unknown][], deletes: string[] = []): void {
  if (!conn) {
    void openConn().then(() => writeMany(puts, deletes));
    return;
  }
  const tx = conn.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const [key, value] of puts) store.put(value, key);
  for (const key of deletes) store.delete(key);
  tx.commit();
}

export const writeKey = (key: string, value: unknown): void => writeMany([[key, value]]);

/** 따로 저장해 둔 사진 전부(이름 → 사진) */
async function readPhotos(): Promise<Map<string, string>> {
  const idb = await openConn();
  return new Promise((resolve, reject) => {
    const out = new Map<string, string>();
    const range = IDBKeyRange.bound(PHOTO_KEY, PHOTO_KEY + '\uffff');
    const req = idb.transaction(STORE, 'readonly').objectStore(STORE).openCursor(range);
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(out);
      out.set(String(cursor.key).slice(PHOTO_KEY.length), cursor.value as string);
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

/*
 * 장부를 저장할 때 사진은 떼어서 한 장씩 따로 쓴다(photoPack.ts 참고).
 * photoIndex는 이미 저장한 사진을 기억하고, storedPhotos는 저장소에 있는 사진 이름들이다.
 */
const photoIndex: PhotoIndex = new Map();
let storedPhotos = new Set<string>();

function persist(next: Db): void {
  const { slim, fresh, used } = packPhotos(next, photoIndex, newId);
  // 지운 사진은 되돌리기(undo)로 살아날 수 있으므로 여기서는 지우지 않는다. 안 쓰는 사진은 다음에 앱을 열 때 치운다.
  void used;
  for (const name of fresh.keys()) storedPhotos.add(name);
  writeMany([...[...fresh].map(([name, photo]): [string, unknown] => [PHOTO_KEY + name, photo]), [KEY, slim]]);
}

/** 저장된 자료에 새로 생긴 칸을 채운다. */
export function normalize(raw: Partial<Db>, ko: boolean): Db {
  const base = emptyDb(ko);
  const merged = { ...base, ...raw, settings: { ...defaultSettings(), ...raw.settings } } as Db;
  merged.pets = merged.pets.map((p) => ({ ...blankPet(p.familyId), ...p }));
  merged.visits = merged.visits.map((v) => blankVisit(v));
  merged.contacts = merged.contacts.map((c) => ({ ...{ emergency: false, pickupOk: true }, ...c }));
  merged.families = merged.families.map((f) => ({ ...{ note: '', referral: '' }, ...f }));
  return merged;
}

/** 첫 목업(localStorage)에 넣어 둔 자료를 새 구조로 옮긴다. */
export function migrateV1(old: Record<string, unknown>, ko: boolean): Db {
  const list = (k: string) => (Array.isArray(old[k]) ? (old[k] as Record<string, unknown>[]) : []);
  const base = emptyDb(ko);
  return normalize(
    {
      ...base,
      settings: { ...base.settings, shopName: String(old.shopName ?? '') },
      families: list('families') as never,
      contacts: list('contacts') as never,
      pets: list('dogs') as never,
      visits: list('visits').map((v) => ({
        ...v,
        petId: v.dogId,
        status: v.status === 'cancelled' ? 'cancelled' : 'planned',
        priceOverride: typeof v.price === 'number' ? v.price : null,
      })) as never,
      updates: list('updates').map((u) => ({ ...u, at: u.createdAt })) as never,
    },
    ko,
  );
}

export async function loadDb(ko: boolean): Promise<void> {
  const saved = await readKey<Db>(KEY);
  if (saved) {
    const photos = await readPhotos();
    db = normalize(unpackPhotos(saved, photos, photoIndex), ko);
    // 어디에서도 안 쓰는 사진(지운 고객·예약의 사진)을 저장소에서 치운다.
    const used = photoNames(saved);
    const orphans = [...photos.keys()].filter((name) => !used.has(name));
    storedPhotos = new Set([...photos.keys()].filter((name) => used.has(name)));
    if (orphans.length > 0) writeMany([], orphans.map((name) => PHOTO_KEY + name));
  } else {
    const old = localStorage.getItem(OLD_KEY);
    db = old ? migrateV1(JSON.parse(old) as Record<string, unknown>, ko) : emptyDb(ko);
  }
  listeners.forEach((l) => l());
}

export const getDb = (): Db => db;

/** 자료가 바뀔 때마다 앞뒤 자료를 받는 곳(서버로 올리는 쪽이 여기에 건다) */
const changeHooks = new Set<(prev: Db, next: Db) => void>();
export const onDbChange = (fn: (prev: Db, next: Db) => void): void => void changeHooks.add(fn);

export function setDb(next: Db): void {
  const prev = db;
  db = next;
  listeners.forEach((l) => l());
  persist(next);
  changeHooks.forEach((fn) => fn(prev, next));
}

export const mutate = (fn: (db: Db) => Db): void => setDb(fn(db));

/** 한 건 저장(있으면 고치고 없으면 더한다) */
export function put<K extends Col>(col: K, item: Db[K][number]): void {
  const list = db[col] as { id: string }[];
  const next = list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
  setDb({ ...db, [col]: next });
}

export function remove(col: Col, id: string): void {
  setDb({ ...db, [col]: (db[col] as { id: string }[]).filter((x) => x.id !== id) });
}

export const saveSettings = (patch: Partial<Settings>): void => setDb({ ...db, settings: { ...db.settings, ...patch } });

export function useDb(): Db {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getDb,
  );
}
