/**
 * 이벤트 팝업을 다시 띄울지 정하는 기록.
 *
 * - 앱 세션(탭/웹뷰)당 한 번: 닫거나 참여하러 나갔다 홈으로 돌아와도 다시 붙잡지 않는다. 앱을 다시 켜면 비워진다.
 * - "하루 동안 보지 않기": 누른 시각부터 24시간 동안 이 기기에서 띄우지 않는다. 이벤트별로 남긴다.
 *
 * 저장이 막힌 환경(프라이빗 모드 등)에서는 기록이 안 남아 한 번 더 뜰 뿐이다.
 */
const SESSION_KEY = "ditto:event-popup:prompted";
const HIDE_KEY_PREFIX = "ditto:event-popup:hidden-until:";
export const HIDE_DURATION_MS = 24 * 60 * 60 * 1000;

export function wasEventPopupPrompted(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markEventPopupPrompted(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    // 위 설명대로 한 번 더 뜰 뿐이다.
  }
}

export function isEventPopupHidden(eventId: string, now: number): boolean {
  try {
    const until = Number(window.localStorage.getItem(HIDE_KEY_PREFIX + eventId));
    return Number.isFinite(until) && now < until;
  } catch {
    return false;
  }
}

export function hideEventPopupForDay(eventId: string, now: number): void {
  try {
    window.localStorage.setItem(HIDE_KEY_PREFIX + eventId, String(now + HIDE_DURATION_MS));
  } catch {
    // 위 설명대로 한 번 더 뜰 뿐이다.
  }
}
