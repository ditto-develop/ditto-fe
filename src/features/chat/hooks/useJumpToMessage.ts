"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** 원문을 잠깐 강조하는 시간. */
const HIGHLIGHT_MS = 1500;
/** 붙인 과거가 그려질 때까지 원문 요소를 찾아보는 최대 프레임 수. */
const MAX_FIND_FRAMES = 30;

type JumpOptions = {
  isLoaded: (messageId: number) => boolean;
  /** 원문이 나올 때까지 과거를 붙인다(useChatRoom.loadUntilMessage). */
  loadUntilMessage: (messageId: number) => Promise<boolean>;
  /** 과거를 붙이기 전에 읽던 자리를 잡아 둔다(useKeepScrollOnPrepend.beginPrepend). */
  beginPrepend: () => void;
  onNotFound: () => void;
};

/**
 * 목록 안에서만 움직여 원문을 가운데에 둔다. scrollIntoView 는 바깥 문서까지 움직인다.
 * 부드럽게 움직이면 첫 몇 프레임은 아직 바닥 근처라, 그사이 사진이 로드되면 useStayAtBottom 이
 * 바닥으로 도로 끌어내린다. 한 번에 옮긴다.
 */
function scrollToCenter(list: HTMLElement, target: HTMLElement): void {
  const listRect = list.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const top =
    list.scrollTop + (targetRect.top - listRect.top) - (list.clientHeight - targetRect.height) / 2;
  list.scrollTop = Math.max(0, top);
}

/**
 * 답장의 인용을 누르면 원문으로 건너뛰어 잠깐 강조한다.
 * 원문이 아직 없으면 과거를 붙인 뒤(스크롤 보정은 기존 경로 그대로) 그려지기를 기다려 옮긴다.
 */
export function useJumpToMessage(
  listRef: RefObject<HTMLElement | null>,
  { isLoaded, loadUntilMessage, beginPrepend, onNotFound }: JumpOptions,
): { highlightedMessageId: number | null; jumpToMessage: (messageId: number) => void } {
  const [highlightedMessageId, setHighlightedMessageId] = useState<number | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameRef = useRef<number | null>(null);
  const loadingRef = useRef(false);

  useEffect(
    () => () => {
      if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const highlight = useCallback((messageId: number) => {
    if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
    setHighlightedMessageId(messageId);
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedMessageId(null);
    }, HIGHLIGHT_MS);
  }, []);

  const scrollWhenRendered = useCallback(
    (messageId: number) => {
      let framesLeft = MAX_FIND_FRAMES;
      const tryScroll = () => {
        const list = listRef.current;
        const target = list?.querySelector<HTMLElement>(`[data-chat-message-id="${messageId}"]`);
        if (list && target) {
          frameRef.current = null;
          scrollToCenter(list, target);
          highlight(messageId);
          return;
        }
        if (framesLeft <= 0) {
          frameRef.current = null;
          onNotFound();
          return;
        }
        framesLeft -= 1;
        frameRef.current = requestAnimationFrame(tryScroll);
      };
      tryScroll();
    },
    [highlight, listRef, onNotFound],
  );

  const jumpToMessage = useCallback(
    (messageId: number) => {
      if (loadingRef.current) return;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);

      if (isLoaded(messageId)) {
        scrollWhenRendered(messageId);
        return;
      }

      loadingRef.current = true;
      beginPrepend();
      void loadUntilMessage(messageId)
        .then((found) => {
          if (found) scrollWhenRendered(messageId);
          else onNotFound();
        })
        .finally(() => {
          loadingRef.current = false;
        });
    },
    [beginPrepend, isLoaded, loadUntilMessage, onNotFound, scrollWhenRendered],
  );

  return { highlightedMessageId, jumpToMessage };
}
