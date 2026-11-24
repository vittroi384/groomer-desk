import type { Col, Db } from '../types';
import { getDb, onDbChange, readKey, setDb, writeKey } from './store';

/*
 * 서버에 장부를 맡기는 구조.
 *
 * 지금은 서버가 없어서 아무 일도 하지 않는다. 나중에 `Backend` 하나만 구현해서 `connect`에 넘기면 된다.
 *
 * 방식: 자료 전체를 통째로 올리지 않고, 바뀐 "한 건"만 올린다(Change).
 *  - 기기에서 무언가 바뀌면 → 바뀐 건들을 뽑아(diffDb) 보낼 목록(outbox)에 쌓고 → 서버로 보낸다(push).
 *  - 인터넷이 끊겨 있으면 목록에 남아 있다가 다음에 보낸다. 목록은 기기에 저장해 두므로 앱을 꺼도 남는다.
 *  - 다른 기기에서 바뀐 것은 → 마지막으로 받은 자리(cursor) 뒤부터 받아(pull) 이 기기 자료에 합친다(applyChanges).
 *  - 같은 건을 두 기기에서 고쳤으면 서버에 나중에 도착한 쪽이 이긴다. 건 단위라 서로 다른 건은 섞여도 안전하다.
 *
 * 서버에 필요한 것(어떤 서버든 같다):
 *  - 표 하나: changes(seq 자동 증가, shop_id, col, id, doc JSON 또는 null, at)
 *  - push = 줄 추가, pull = "seq > cursor"인 줄을 순서대로 돌려주고 마지막 seq를 cursor로 준다.
 *  - 가게마다 자기 shop_id 줄만 읽고 쓰게 막는다(로그인한 계정 → shop_id).
 *
 * 붙이기 전에 정할 것: 사진은 지금 자료 안에 글자(data URL)로 들어 있어서 건 하나가 크다.
 * 서버를 붙일 때 사진은 파일 저장소에 올리고 자료에는 주소만 두도록 바꿔야 한다.
 */

/** 바뀐 한 건. doc이 null이면 지워진 것이다. 설정은 col 'settings', id 'settings' 한 건으로 다룬다. */
export type Change = { col: Col | 'settings'; id: string; doc: unknown; at: string };

export type Backend = {
  /** 바뀐 건들을 서버에 올린다. 실패하면 던진다(그러면 목록에 남아 다음에 다시 보낸다). */
  push(shopId: string, changes: Change[]): Promise<void>;
  /** cursor 뒤에 서버에 쌓인 건들을 순서대로 받는다. 처음에는 cursor를 빈 글자로 준다. */
  pull(shopId: string, cursor: string): Promise<{ changes: Change[]; cursor: string }>;
};

type Row = { id: string };
const cols = (db: Db): Col[] => (Object.keys(db) as (keyof Db)[]).filter((k): k is Col => k !== 'settings');

/** 두 자료를 견줘 바뀐 건만 뽑는다. 안 바뀐 목록은 같은 배열이라 건너뛰므로 싸다. */
export function diffDb(prev: Db, next: Db, at: string): Change[] {
  const out: Change[] = [];
  if (prev.settings !== next.settings && JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) out.push({ col: 'settings', id: 'settings', doc: next.settings, at });
  for (const col of cols(next)) {
    const before = prev[col] as Row[];
    const after = next[col] as Row[];
    if (before === after) continue;
    const old = new Map(before.map((x) => [x.id, x]));
    for (const item of after) {
      if (old.get(item.id) !== item) out.push({ col, id: item.id, doc: item, at });
      old.delete(item.id);
    }
    for (const id of old.keys()) out.push({ col, id, doc: null, at });
  }
  return out;
}

/** 받은 건들을 순서대로 자료에 합친다. */
export function applyChanges(db: Db, changes: Change[]): Db {
  let next = db;
  for (const c of changes) {
    if (c.col === 'settings') {
      if (c.doc) next = { ...next, settings: c.doc as Db['settings'] };
      continue;
    }
    const list = next[c.col] as Row[];
    const has = list.some((x) => x.id === c.id);
    const doc = c.doc as Row | null;
    const updated = doc === null ? list.filter((x) => x.id !== c.id) : has ? list.map((x) => (x.id === c.id ? doc : x)) : [...list, doc];
    next = { ...next, [c.col]: updated };
  }
  return next;
}

/* ───────── 실제로 주고받는 부분(서버를 연결했을 때만 돈다) ───────── */

const OUTBOX = 'outbox';
const CURSOR = 'syncCursor';

let backend: Backend | null = null;
let shopId = '';
let outbox: Change[] = [];
let cursor = '';
let sending = false;
let applying = false;
let lastError = '';

export const syncStatus = () => ({ connected: backend !== null, pending: outbox.length, lastError });

async function flush(): Promise<void> {
  if (sending || !backend) return;
  sending = true;
  try {
    while (outbox.length > 0) {
      const batch = outbox.slice(0, 200);
      await backend.push(shopId, batch);
      outbox = outbox.slice(batch.length);
      writeKey(OUTBOX, outbox);
    }
    lastError = '';
  } catch (e) {
    lastError = String(e); // 목록에 남겨 두고 다음 변경이나 syncNow 때 다시 보낸다.
  } finally {
    sending = false;
  }
}

/** 서버에 쌓인 다른 기기의 변경을 받아 합치고, 못 보낸 것을 보낸다. */
export async function syncNow(): Promise<void> {
  if (!backend) return;
  await flush();
  const got = await backend.pull(shopId, cursor);
  if (got.changes.length > 0) {
    applying = true;
    try {
      setDb(applyChanges(getDb(), got.changes));
    } finally {
      applying = false;
    }
  }
  cursor = got.cursor;
  writeKey(CURSOR, cursor);
}

/**
 * 서버를 연결한다. 이 기기에서 처음 연결하는 것이면 지금 있는 자료를 전부 올릴 목록에 넣는다.
 * 그 뒤로는 바뀔 때마다 바뀐 건만 올라간다.
 */
export async function connect(server: Backend, shop: string, emptyDb: Db): Promise<void> {
  backend = server;
  shopId = shop;
  const savedCursor = await readKey<string>(CURSOR);
  outbox = (await readKey<Change[]>(OUTBOX)) ?? [];
  cursor = savedCursor ?? '';
  if (savedCursor === undefined && outbox.length === 0) {
    outbox = diffDb(emptyDb, getDb(), new Date().toISOString());
    writeKey(OUTBOX, outbox);
  }
  await syncNow();
}

onDbChange((prev, next) => {
  if (!backend || applying) return; // 서버에서 받은 변경을 다시 올리지 않는다.
  const changes = diffDb(prev, next, new Date().toISOString());
  if (changes.length === 0) return;
  outbox = [...outbox, ...changes];
  writeKey(OUTBOX, outbox);
  void flush();
});
