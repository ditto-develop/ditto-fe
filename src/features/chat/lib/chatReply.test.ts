import { describe, expect, it, vi } from "vitest";

import {
  buildOutgoingMessage,
  fetchMessagesUntil,
  getMessageActions,
  toParentMessage,
  toReplyPreview,
} from "@/features/chat/lib/chatReply";
import type { ChatMessage, ChatMessagesPage, ChatMessageType } from "@/features/chat/model/types";

function message(id: number, messageType: ChatMessageType = "TEXT", senderId: number | null = 2): ChatMessage {
  return {
    id,
    roomId: 1,
    senderId,
    messageType,
    content: `msg-${id}`,
    imageUrl: messageType === "IMAGE" ? `https://s3/${id}` : null,
    unreadCount: 0,
    createdAt: "2026-06-05 17:00:00",
    parentMessage: null,
    mentions: [],
  };
}

const QUIZ_CARD_CONTENT = JSON.stringify({
  quizId: 4202,
  question: "반려견 이름을 짓는다면?",
  choices: [{ choiceId: 1, content: "후추" }],
  senderChoiceId: 1,
  peerChoiceId: 1,
  hintQuestion: null,
});

describe("toReplyPreview", () => {
  const parent = (messageType: ChatMessageType, content: string, senderId = 2) => ({
    id: 9,
    senderId,
    messageType,
    content,
    imageUrl: messageType === "IMAGE" ? "https://s3/9" : null,
  });

  it("글은 본문을 미리보기로 쓰고 썸네일이 없다", () => {
    expect(toReplyPreview(parent("TEXT", "주말에 봐요"), 1, "수민")).toEqual({
      header: "수민에게 답장",
      previewText: "주말에 봐요",
      thumbnailUrl: null,
    });
  });

  it("사진은 '사진'과 썸네일, 질문 카드는 문항이다", () => {
    expect(toReplyPreview(parent("IMAGE", "chat/1/key"), 1, "수민")).toMatchObject({
      previewText: "사진",
      thumbnailUrl: "https://s3/9",
    });
    expect(toReplyPreview(parent("QUIZ_CARD", QUIZ_CARD_CONTENT), 1, "수민").previewText).toBe(
      "반려견 이름을 짓는다면?",
    );
  });

  it("읽지 못한 카드 JSON 을 그대로 보이지 않는다", () => {
    expect(toReplyPreview(parent("QUIZ_CARD", "{broken"), 1, "수민").previewText).toBe("질문");
  });

  it("내 메시지에 답하면 '나에게 답장', 모르는 사람은 넘겨받은 대체 이름을 쓴다", () => {
    expect(toReplyPreview(parent("TEXT", "a", 1), 1, "수민").header).toBe("나에게 답장");
    expect(toReplyPreview(parent("TEXT", "a"), null, "알 수 없음").header).toBe("알 수 없음에게 답장");
  });
});

describe("getMessageActions", () => {
  it("글은 답장·복사, 사진·질문 카드는 답장만", () => {
    expect(getMessageActions(message(1, "TEXT"), true)).toEqual(["reply", "copy"]);
    expect(getMessageActions(message(1, "IMAGE"), true)).toEqual(["reply"]);
    expect(getMessageActions(message(1, "QUIZ_CARD"), true)).toEqual(["reply"]);
  });

  it("보낼 수 없는 방이면 답장을 빼고, 남는 게 없으면 메뉴도 없다", () => {
    expect(getMessageActions(message(1, "TEXT"), false)).toEqual(["copy"]);
    expect(getMessageActions(message(1, "IMAGE"), false)).toEqual([]);
  });

  it("SYSTEM·QUIZ_HINT 는 메뉴가 없다", () => {
    expect(getMessageActions(message(1, "SYSTEM"), true)).toEqual([]);
    expect(getMessageActions(message(1, "QUIZ_HINT", null), true)).toEqual([]);
  });
});

describe("toParentMessage", () => {
  it("인용에 필요한 필드만 옮긴다", () => {
    expect(toParentMessage(message(7, "IMAGE"))).toEqual({
      id: 7,
      senderId: 2,
      messageType: "IMAGE",
      content: "msg-7",
      imageUrl: "https://s3/7",
    });
  });

  it("인용할 수 없는 메시지는 null", () => {
    expect(toParentMessage(message(7, "SYSTEM"))).toBeNull();
  });
});

describe("buildOutgoingMessage", () => {
  it("답장일 때만 parentMessageId 를 싣는다", () => {
    expect(buildOutgoingMessage("안녕", "TEXT", 28)).toEqual({
      content: "안녕",
      messageType: "TEXT",
      parentMessageId: 28,
    });
    expect(buildOutgoingMessage("chat/1/key", "IMAGE", null)).toEqual({
      content: "chat/1/key",
      messageType: "IMAGE",
    });
  });

  it("언급이 있을 때만 mentions 를 싣는다", () => {
    const mentions = [{ memberId: 7, start: 0, end: 3 }];
    expect(buildOutgoingMessage("@수민 안녕", "TEXT", 28, mentions)).toEqual({
      content: "@수민 안녕",
      messageType: "TEXT",
      parentMessageId: 28,
      mentions,
    });
    expect(buildOutgoingMessage("안녕", "TEXT", null, [])).toEqual({ content: "안녕", messageType: "TEXT" });
  });
});

describe("fetchMessagesUntil", () => {
  const page = (ids: number[], nextCursor: number | null): ChatMessagesPage => ({
    messages: ids.map((id) => message(id)),
    nextCursor,
    myLastReadMessageId: null,
  });

  it("첫 응답에 원문이 있으면 한 번만 부른다", async () => {
    const fetchRange = vi.fn().mockResolvedValue(page([9, 8, 7, 6, 5], 5));

    const result = await fetchMessagesUntil(5, 10, fetchRange);

    expect(fetchRange).toHaveBeenCalledTimes(1);
    expect(fetchRange).toHaveBeenCalledWith(10, 5);
    expect(result.found).toBe(true);
    expect(result.messages.map((item) => item.id)).toEqual([9, 8, 7, 6, 5]);
    expect(result.nextCursor).toBe(5);
  });

  it("원문이 없으면 같은 fromMessageId 로 nextCursor 부터 다시 부른다", async () => {
    const fetchRange = vi
      .fn()
      .mockResolvedValueOnce(page([9, 8], 8))
      .mockResolvedValueOnce(page([7, 6, 5], null));

    const result = await fetchMessagesUntil(5, 10, fetchRange);

    expect(fetchRange).toHaveBeenNthCalledWith(2, 8, 5);
    expect(result.found).toBe(true);
    expect(result.messages.map((item) => item.id)).toEqual([9, 8, 7, 6, 5]);
    expect(result.nextCursor).toBeNull();
  });

  it("더 볼 게 없으면 못 찾은 채 끝낸다", async () => {
    const fetchRange = vi.fn().mockResolvedValue(page([9, 8, 6], null));

    const result = await fetchMessagesUntil(5, 10, fetchRange);

    expect(result.found).toBe(false);
    expect(fetchRange).toHaveBeenCalledTimes(1);
  });

  it("정해진 횟수를 넘기면 멈춘다", async () => {
    let cursor = 100;
    const fetchRange = vi.fn().mockImplementation(async () => {
      cursor -= 1;
      return page([cursor], cursor);
    });

    const result = await fetchMessagesUntil(1, 100, fetchRange, 3);

    expect(result.found).toBe(false);
    expect(fetchRange).toHaveBeenCalledTimes(3);
  });

  it("커서가 앞으로 가지 않으면 같은 구간을 다시 부르지 않는다", async () => {
    const fetchRange = vi.fn().mockResolvedValue(page([9], 10));

    const result = await fetchMessagesUntil(5, 10, fetchRange);

    expect(result.found).toBe(false);
    expect(fetchRange).toHaveBeenCalledTimes(1);
  });
});
