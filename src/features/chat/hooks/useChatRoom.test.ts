import { describe, expect, it } from "vitest";

import { applyReadEvent, mergeAscending } from "@/features/chat/hooks/useChatRoom";
import type { ChatMessage } from "@/features/chat/model/types";

function message(id: number, content = `msg-${id}`): ChatMessage {
  return {
    id,
    roomId: 1,
    senderId: 2,
    messageType: "TEXT",
    content,
    imageUrl: null,
    unreadCount: 2,
    createdAt: "2026-06-03 17:00:00",
    parentMessage: null,
  };
}

describe("mergeAscending", () => {
  it("keeps messages sorted by id ascending", () => {
    const merged = mergeAscending([message(3)], [message(1), message(2)]);
    expect(merged.map((item) => item.id)).toEqual([1, 2, 3]);
  });

  it("de-duplicates by id so STOMP and REST resume can overlap", () => {
    // 재연결 리줌은 이미 소켓으로 받은 메시지를 다시 가져올 수 있다.
    const merged = mergeAscending([message(1), message(2)], [message(2), message(3)]);
    expect(merged.map((item) => item.id)).toEqual([1, 2, 3]);
  });

  it("lets the incoming copy win for the same id", () => {
    const merged = mergeAscending([message(1, "stale")], [message(1, "fresh")]);
    expect(merged).toHaveLength(1);
    expect(merged[0].content).toBe("fresh");
  });

  it("keeps the lower unreadCount so a REST copy taken before the read cannot revive the badge", () => {
    // READ 로 0 이 된 뒤에 읽음 전 값(1)을 든 리줌 응답이 도착한 경우.
    const merged = mergeAscending(
      [{ ...message(1, "stale"), unreadCount: 0 }],
      [{ ...message(1, "fresh"), unreadCount: 1 }],
    );
    expect(merged[0]).toMatchObject({ content: "fresh", unreadCount: 0 });
  });

  it("takes a lower unreadCount from the incoming copy", () => {
    const merged = mergeAscending([{ ...message(1), unreadCount: 1 }], [{ ...message(1), unreadCount: 0 }]);
    expect(merged[0].unreadCount).toBe(0);
  });

  it("returns the current list untouched when nothing arrives", () => {
    const current = [message(1)];
    expect(mergeAscending(current, [])).toBe(current);
  });
});

describe("applyReadEvent", () => {
  const read = {
    type: "READ" as const, roomId: 1, memberId: 3,
    previousLastReadMessageId: 40, lastReadMessageId: 42,
  };

  it("decrements messages inside the reader's new read interval", () => {
    const result = applyReadEvent([message(40), message(41), message(42), message(43)], read);
    expect(result.map((item) => item.unreadCount)).toEqual([2, 1, 1, 2]);
  });

  it("decrements the partner's messages when I am the reader", () => {
    // 내 READ도 방 토픽으로 돌아온다. 상대(senderId 2)의 버블 숫자가 줄어야 한다.
    const result = applyReadEvent([message(41), { ...message(42), senderId: 1 }], {
      ...read, memberId: 1,
    });
    expect(result.map((item) => item.unreadCount)).toEqual([1, 2]);
  });

  it("does not decrement the earlier interval again on the next read", () => {
    const first = applyReadEvent([message(40), message(41), message(42)], {
      ...read, previousLastReadMessageId: null, lastReadMessageId: 40,
    });
    expect(applyReadEvent(first, read).map((item) => item.unreadCount)).toEqual([1, 1, 1]);
  });

  it("ignores other rooms, the reader's own messages, SYSTEM and zero counts", () => {
    const messages = [
      { ...message(41), roomId: 2 },
      { ...message(41), senderId: 3 },
      { ...message(41), messageType: "SYSTEM" as const },
      { ...message(41), unreadCount: 0 },
    ];
    expect(applyReadEvent(messages, read)).toEqual(messages);
  });
});
