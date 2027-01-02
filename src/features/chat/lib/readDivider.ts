import type { ChatMessage } from "@/features/chat/model/types";

/**
 * 방에 들어왔을 때 "여기까지 읽었어요"를 그을 메시지 id. 그 메시지 바로 아래에 긋는다. 그을 자리가 없으면 null.
 *
 * 내가 보내고 바로 나가면 서버 읽음 위치가 내 메시지보다 앞에 남는다. 내가 보낸 글은 읽은 것으로 보고 건너뛴다.
 */
export function findReadDividerId(
  ascending: ChatMessage[],
  lastReadMessageId: number | null,
  myMemberId: number | null,
): number | null {
  if (lastReadMessageId === null) return null;
  const firstUnread = ascending.findIndex(
    (message) => message.id > lastReadMessageId && message.senderId !== myMemberId,
  );
  return firstUnread > 0 ? ascending[firstUnread - 1].id : null;
}
