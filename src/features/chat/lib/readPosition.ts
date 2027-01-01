import { STORAGE_EPOCH } from "@/shared/lib/staleLocalIds";

// 서버가 읽음 요청을 확인한 위치만 기록한다. 계정이나 방이 달라지면 이전 기록을 쓰지 않는다.
function positionKey(memberId: number, roomId: number) {
  return `ditto.chatRead.${STORAGE_EPOCH}.${memberId}.${roomId}`;
}

export function getReadPosition(memberId: number | null, roomId: number): number | null {
  if (memberId === null) return null;
  try {
    const id = Number(window.localStorage.getItem(positionKey(memberId, roomId)));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function saveReadPosition(memberId: number | null, roomId: number, messageId: number) {
  if (memberId === null || messageId <= (getReadPosition(memberId, roomId) ?? 0)) return;
  try {
    window.localStorage.setItem(positionKey(memberId, roomId), String(messageId));
  } catch {
    // 저장소가 막혀 있어도 서버 읽음 처리는 계속한다.
  }
}
