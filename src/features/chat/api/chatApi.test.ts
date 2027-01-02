import { afterEach, describe, expect, it, vi } from "vitest";

import { getChatMessages } from "@/features/chat/api/chatApi";
import { clearChatImageUrlCache } from "@/features/chat/lib/chatImageUrlCache";
import { externalApiFetch } from "@/shared/lib/api/externalClient";

vi.mock("@/shared/lib/api/externalClient", () => ({ externalApiFetch: vi.fn() }));

const HOST = "https://ditto-bucket.s3.ap-northeast-2.amazonaws.com";

function presigned(signature: string): string {
  return (
    `${HOST}/chat/1/a.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256` +
    `&X-Amz-Date=20260918T000000Z&X-Amz-Expires=3600&X-Amz-Signature=${signature}`
  );
}

function pageWithImageParent(signature: string) {
  return {
    messages: [
      {
        id: 31,
        roomId: 1,
        senderId: 2,
        messageType: "TEXT",
        content: "답장",
        imageUrl: null,
        unreadCount: 0,
        createdAt: "2026-09-18 09:00:00",
        parentMessage: {
          id: 29,
          senderId: 1,
          messageType: "IMAGE",
          content: "chat/1/a.jpg",
          imageUrl: presigned(signature),
        },
      },
    ],
    nextCursor: null,
  };
}

afterEach(() => {
  clearChatImageUrlCache();
  vi.useRealTimers();
});

describe("getChatMessages", () => {
  it("답장 원문 사진의 presigned URL 도 처음 받은 것으로 고정한다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-18T00:00:00Z"));
    vi.mocked(externalApiFetch)
      .mockResolvedValueOnce(pageWithImageParent("sig-1"))
      .mockResolvedValueOnce(pageWithImageParent("sig-2"));

    const first = await getChatMessages(1);
    const second = await getChatMessages(1);

    expect(first.messages[0].parentMessage?.imageUrl).toBe(presigned("sig-1"));
    expect(second.messages[0].parentMessage?.imageUrl).toBe(presigned("sig-1"));
  });

  it("답장·언급·읽은 위치가 없는 응답은 null 과 빈 배열로 맞춘다", async () => {
    const withoutParent: Record<string, unknown> = { ...pageWithImageParent("sig").messages[0] };
    delete withoutParent.parentMessage;
    vi.mocked(externalApiFetch).mockResolvedValueOnce({ messages: [withoutParent], nextCursor: null });

    const page = await getChatMessages(1);

    expect(page.messages[0].parentMessage).toBeNull();
    expect(page.messages[0].mentions).toEqual([]);
    expect(page.myLastReadMessageId).toBeNull();
  });
});
