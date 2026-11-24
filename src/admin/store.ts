import { useSyncExternalStore } from 'react';
import { readKey, writeKey } from '../data/store';
import { newId } from '../types';
import { emptyPlatform, LOCAL_TENANT, type Platform, type PlatformCol, type PlatformSettings } from './model';

/* 통합 관리자 자료 저장. 가게 자료(data/store.ts)와 같은 방식으로 이 기기에만 둔다. */

const KEY = 'platform';
let platform: Platform = emptyPlatform();
const listeners = new Set<() => void>();

/** 저장된 자료에 새로 생긴 칸을 채우고, 이 기기의 가게 줄이 빠져 있으면 넣는다. */
export function normalizePlatform(raw: Partial<Platform>): Platform {
  const base = emptyPlatform();
  const merged = { ...base, ...raw, settings: { ...base.settings, ...raw.settings } } as Platform;
  if (!merged.tenants.some((t) => t.id === LOCAL_TENANT)) merged.tenants = [base.tenants[0], ...merged.tenants];
  merged.tenants = merged.tenants.map((t) => ({ ...base.tenants[0], ...t }));
  // 전에 저장한 요금제에는 문자 건수가 없다: 기본 요금제는 기본값으로, 나머지는 0으로 채운다.
  merged.plans = merged.plans.map((x) => {
    const std = base.plans.find((b) => b.id === x.id);
    return { ...x, smsIncluded: x.smsIncluded ?? std?.smsIncluded ?? 0, whiteLabel: x.whiteLabel ?? std?.whiteLabel ?? false };
  });
  return merged;
}

export async function loadPlatform(): Promise<void> {
  const saved = await readKey<Platform>(KEY);
  platform = saved ? normalizePlatform(saved) : emptyPlatform();
  listeners.forEach((l) => l());
}

export const getPlatform = (): Platform => platform;

export function setPlatform(next: Platform): void {
  platform = next;
  listeners.forEach((l) => l());
  writeKey(KEY, next);
}

/** 관리자가 한 일을 활동 기록에 남기면서 자료를 바꾼다. */
export function act(action: string, target: string, change: (p: Platform) => Platform): void {
  const next = change(platform);
  setPlatform({ ...next, audit: [{ id: newId(), at: new Date().toISOString(), action, target }, ...next.audit].slice(0, 300) });
}

export const upsert = <K extends PlatformCol>(p: Platform, col: K, item: Platform[K][number]): Platform => {
  const list = p[col] as { id: string }[];
  return { ...p, [col]: list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item] };
};

export const without = (p: Platform, col: PlatformCol, id: string): Platform => ({ ...p, [col]: (p[col] as { id: string }[]).filter((x) => x.id !== id) });

export const savePlatformSettings = (patch: Partial<PlatformSettings>): void => setPlatform({ ...platform, settings: { ...platform.settings, ...patch } });

export function usePlatform(): Platform {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getPlatform,
  );
}
