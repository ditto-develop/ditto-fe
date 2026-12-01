"use client";

import { useCallback, useRef, useState } from "react";

import { getChatMessages, getChatMessagesFrom } from "@/features/chat/api/chatApi";
import { fetchMessagesUntil } from "@/features/chat/lib/chatReply";
import type { ChatMessage } from "@/features/chat/model/types";

/** busy 는 다른 과거 조회가 진행 중이라 이번 요청을 건너뛰었다는 뜻이다. */
export type LoadUntilResult = "found" | "missing" | "busy";

/**
 * 과거 커서는 더 오래된 쪽으로만 움직인다. 한쪽이라도 null(더 없음)이면 null 이다.
 * 늦게 끝난 조회가 커서를 더 최신 값으로 되돌리면 이미 받은 구간을 다시 부르게 된다.
 */
export function pickOlderCursor(current: number | null, incoming: number | null): number | null {
  if (current === null || incoming === null) return null;
  return Math.min(current, incoming);
}

type UseOlderMessagesResult = {
  hasMore: boolean;
  loadingOlder: boolean;
  loadOlder: () => Promise<void>;
  /**
   * 답장 원문이 나올 때까지 과거를 이어 붙인다(fromMessageId 구간 조회). 붙이는 동안 loadingOlder 가
   * 켜져 목록의 스크롤 보정(useKeepScrollOnPrepend)이 그대로 돈다. 이미 불러온 원문인지는 부르는 쪽이 본다.
   */
  loadUntilMessage: (messageId: number) => Promise<LoadUntilResult>;
  /** 첫 페이지를 받은 뒤 커서를 그 응답 값으로 맞춘다. */
  resetOlderCursor: (cursor: number | null) => void;
};

/** 위로 스크롤과 원문 건너뛰기가 함께 쓰는 과거 조회. 한 번에 하나만 돈다. */
export function useOlderMessages(
  roomId: number,
  oldestLoadedId: number | undefined,
  appendOlder: (messages: ChatMessage[]) => void,
): UseOlderMessagesResult {
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const inFlightRef = useRef(false);

  const startLoading = useCallback(() => {
    inFlightRef.current = true;
    setLoadingOlder(true);
  }, []);

  const finishLoading = useCallback(() => {
    inFlightRef.current = false;
    setLoadingOlder(false);
  }, []);

  const loadOlder = useCallback(async () => {
    if (nextCursor == null || inFlightRef.current) return;

    startLoading();
    try {
      const page = await getChatMessages(roomId, nextCursor);
      appendOlder(page.messages);
      setNextCursor((previous) => pickOlderCursor(previous, page.nextCursor));
    } catch {
      // 위로 스크롤 실패는 조용히 넘긴다. 다음 스크롤에서 다시 시도된다.
    } finally {
      finishLoading();
    }
  }, [appendOlder, finishLoading, nextCursor, roomId, startLoading]);

  const loadUntilMessage = useCallback(
    async (messageId: number): Promise<LoadUntilResult> => {
      if (inFlightRef.current) return "busy";
      if (oldestLoadedId === undefined) return "missing";

      startLoading();
      try {
        const result = await fetchMessagesUntil(messageId, oldestLoadedId, (cursor, fromMessageId) =>
          getChatMessagesFrom(roomId, cursor, fromMessageId),
        );
        appendOlder(result.messages);
        const fetchedCursor = result.nextCursor;
        if (fetchedCursor !== undefined) {
          setNextCursor((previous) => pickOlderCursor(previous, fetchedCursor));
        }
        return result.found ? "found" : "missing";
      } catch {
        return "missing";
      } finally {
        finishLoading();
      }
    },
    [appendOlder, finishLoading, oldestLoadedId, roomId, startLoading],
  );

  return {
    hasMore: nextCursor != null,
    loadingOlder,
    loadOlder,
    loadUntilMessage,
    resetOlderCursor: setNextCursor,
  };
}
