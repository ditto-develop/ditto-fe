import { describe, expect, it } from "vitest";

import { findReadDividerId } from "@/features/chat/lib/readDivider";
import type { ChatMessage } from "@/features/chat/model/types";

const ME = 1;
const message = (id: number, senderId: number): ChatMessage => ({
  id,
  roomId: 1,
  senderId,
  messageType: "TEXT",
  content: `msg-${id}`,
  imageUrl: null,
  unreadCount: 0,
  createdAt: "2026-06-03 17:00:00",
  parentMessage: null,
  mentions: [],
});

describe("findReadDividerId", () => {
  it("읽은 메시지와 새 메시지 사이에 긋는다. 방마다 id 가 연속이 아니어도 된다", () => {
    expect(findReadDividerId([message(40, 2), message(42, 2), message(47, 2)], 40, ME)).toBe(40);
    expect(findReadDividerId([message(38, 2), message(42, 2)], 40, ME)).toBe(38);
  });

  it("읽은 위치 뒤에 내가 보낸 글은 읽은 것으로 보고 건너뛴다", () => {
    expect(findReadDividerId([message(40, 2), message(41, ME), message(42, 2)], 40, ME)).toBe(41);
    expect(findReadDividerId([message(40, 2), message(41, ME)], 40, ME)).toBeNull();
  });

  it("처음 들어왔거나 다 읽었거나 읽은 메시지가 목록에 없으면 긋지 않는다", () => {
    expect(findReadDividerId([message(40, 2)], null, ME)).toBeNull();
    expect(findReadDividerId([message(40, 2)], 40, ME)).toBeNull();
    expect(findReadDividerId([message(40, 2)], 10, ME)).toBeNull();
    expect(findReadDividerId([], 10, ME)).toBeNull();
  });
});
