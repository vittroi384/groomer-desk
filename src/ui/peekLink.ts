import { useSearchParams } from 'react-router-dom';

/*
 * 옆 패널 주소 규칙: 지금 화면 주소 뒤에 ?peek=v:<방문 id> 또는 ?peek=p:<고객 id>.
 * 패널 본체는 peek.tsx에 있고, 여기에는 링크를 만드는 쪽에서 쓰는 것만 둔다.
 */

export type PeekKind = 'v' | 'p';

/** 지금 화면을 유지한 채 옆 패널을 여는 링크 값 */
export const peekTo = (kind: PeekKind, id: string) => ({ search: `?peek=${kind}:${id}` });

export function usePeek(): { kind: PeekKind; id: string } | null {
  const [params] = useSearchParams();
  const [kind, id] = (params.get('peek') ?? '').split(':');
  return (kind === 'v' || kind === 'p') && id ? { kind, id } : null;
}
