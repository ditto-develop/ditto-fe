/**
 * 홈 벨 배지가 읽는 안 읽은 알림 수.
 *
 * 앱 아이콘 숫자와 갈리지 않게 여기서 직접 조회하지 않는다. `syncUnreadBadges` 가 한 번 조회한
 * 값을 아이콘과 여기에 같이 넣는다. 구조는 chatUnreadStore 와 같다.
 */

let count = 0;
const listeners = new Set<() => void>();

export function getNotificationUnreadCount(): number {
  return count;
}

export function subscribeNotificationUnread(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setNotificationUnreadCount(next: number): void {
  if (next === count) return;
  count = next;
  listeners.forEach((listener) => listener());
}
