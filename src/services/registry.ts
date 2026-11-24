import { useSyncExternalStore } from 'react';
import type { Services } from './ports';

/* 끼워 둔 서비스를 한곳에 둔다. 화면은 `useService`로 읽고, 끼워지면 바로 다시 그린다. */

const slots: Services = { cardPay: null, billing: null, messenger: null, auth: null, backend: null };
const listeners = new Set<() => void>();
let version = 0;

/** 서비스를 끼운다. null을 주면 뺀다. */
export function plug<K extends keyof Services>(name: K, impl: Services[K]): void {
  slots[name] = impl;
  version += 1;
  listeners.forEach((fn) => fn());
}

export const service = <K extends keyof Services>(name: K): Services[K] => slots[name];

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** 끼워진 서비스를 읽는다. 없으면 null — 그때는 손으로 적는 방식이나 "준비 중"으로 보여 준다. */
export function useService<K extends keyof Services>(name: K): Services[K] {
  useSyncExternalStore(subscribe, () => version);
  return slots[name];
}
