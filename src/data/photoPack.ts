/*
 * 사진을 장부와 따로 저장하기 위한 포장.
 *
 * 화면에서는 사진을 장부 안에 글자(data URL)로 들고 있지만, 그대로 저장하면
 * 무언가 하나 바꿀 때마다 사진 전부를 다시 쓰게 된다(사진 1000장이면 70MB).
 * 그래서 저장할 때는 사진 자리에 짧은 표(ref)만 남기고, 사진은 한 장씩 따로 한 번만 쓴다.
 * 읽을 때는 표를 다시 사진으로 바꿔 끼운다.
 */

export const PHOTO_KEY = 'photo:';
const REF = 'idbphoto:';
const LOST = 'idbphoto-lost';
const isPhoto = (v: unknown): v is string => typeof v === 'string' && v.length > 512 && v.startsWith('data:image/');

/** 사진 글자 → 저장 이름. 한 번 본 사진은 다시 쓰지 않도록 기억해 둔다. */
export type PhotoIndex = Map<string, string>;

/**
 * 장부에서 사진을 떼어 낸다.
 * slim은 사진 자리에 표만 남은 가벼운 장부, fresh는 이번에 처음 나온 사진들(이름 → 사진), used는 쓰이고 있는 이름들.
 */
export function packPhotos<T>(db: T, index: PhotoIndex, newName: () => string): { slim: T; fresh: Map<string, string>; used: Set<string> } {
  const fresh = new Map<string, string>();
  const used = new Set<string>();
  const json = JSON.stringify(db, (_key, value: unknown) => {
    if (!isPhoto(value)) return value;
    let name = index.get(value);
    if (!name) {
      name = newName();
      index.set(value, name);
      fresh.set(name, value);
    }
    used.add(name);
    return REF + name;
  });
  return { slim: JSON.parse(json) as T, fresh, used };
}

/** 가벼운 장부에 적힌 사진 이름들 */
export function photoNames(slim: unknown): Set<string> {
  const names = new Set<string>();
  JSON.stringify(slim, (_key, value: unknown) => {
    if (typeof value === 'string' && value.startsWith(REF)) names.add(value.slice(REF.length));
    return value;
  });
  return names;
}

/**
 * 표를 사진으로 되돌린다. 사진을 못 찾은 표는 지운다(목록에서는 빼고, 한 칸짜리는 비운다).
 * 무거운 사진 글자는 마지막에 한 번만 끼우므로, 사진이 많아도 다시 글자로 풀었다 묶지 않는다.
 */
export function unpackPhotos<T>(slim: T, photos: Map<string, string>, index?: PhotoIndex): T {
  const missing = (v: unknown) => typeof v === 'string' && v.startsWith(REF) && !photos.has(v.slice(REF.length));
  // 1) 잃어버린 사진의 표를 치운다(가벼운 장부에서만 일어난다).
  const marked = JSON.stringify(slim, (_key, value: unknown) => (missing(value) ? LOST : value));
  const cleaned = JSON.parse(marked, (_key, value: unknown) => (Array.isArray(value) ? value.filter((x) => x !== LOST) : value)) as unknown;
  const tidy = JSON.stringify(cleaned, (_key, value: unknown) => (value === LOST ? '' : value));
  // 2) 남은 표에 사진을 끼운다.
  return JSON.parse(tidy, (_key, value: unknown) => {
    if (typeof value !== 'string' || !value.startsWith(REF)) return value;
    const name = value.slice(REF.length);
    const photo = photos.get(name)!;
    index?.set(photo, name);
    return photo;
  }) as T;
}
