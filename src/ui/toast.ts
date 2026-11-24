import { getDb, setDb } from '../data/store';

/* 화면 아래에 잠깐 뜨는 알림과 되돌리기. 그리는 쪽(Toaster)은 feedback.tsx에 있다. */

type Toast = { id: number; text: string; undo?: () => void };
let toasts: Toast[] = [];
let nextId = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function toast(text: string, undo?: () => void): void {
  const id = nextId++;
  toasts = [...toasts.slice(-2), { id, text, undo }];
  emit();
  setTimeout(() => dismiss(id), undo ? 6000 : 3000);
}

export function dismiss(id: number): void {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** 자료를 바꾸는 동작을 하고, 되돌리기 버튼이 달린 알림을 띄운다. */
export function withUndo(text: string, action: () => void): void {
  const before = getDb();
  action();
  toast(text, () => setDb(before));
}

export const subscribeToasts = (l: () => void): (() => void) => {
  subs.add(l);
  return () => subs.delete(l);
};
export const getToasts = (): Toast[] => toasts;
