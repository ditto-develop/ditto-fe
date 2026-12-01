"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { useToast } from "@/context/ToastContext";
import type { LoadUntilResult } from "@/features/chat/hooks/useOlderMessages";

const HIGHLIGHT_DURATION_MS = 1500;
/** 붙인 과거가 그려질 때까지 원문 요소를 찾아보는 최대 프레임 수. */
const MAX_FIND_FRAMES = 30;

type JumpOptions = {
  isLoaded: (messageId: number) => boolean;
  /** 위로 스크롤로 과거를 붙이는 중이면 이번 이동은 건너뛴다. */
  isPrependPending: () => boolean;
  loadUntilMessage: (messageId: number) => Promise<LoadUntilResult>;
  /** 과거를 붙이기 전에 읽던 자리를 잡아 둔다(useKeepScrollOnPrepend.beginPrepend). */
  beginPrepend: () => void;
};

/**
 * 답장의 인용을 누르면 원문으로 건너뛰어 잠깐 강조한다.
 * 원문이 아직 없으면 과거를 붙인 뒤(스크롤 보정은 기존 경로 그대로) 그려지기를 기다려 옮긴다.
 */
export function useJumpToMessage(
  listRef: RefObject<HTMLElement | null>,
  { isLoaded, isPrependPending, loadUntilMessage, beginPrepend }: JumpOptions,
): { highlightedMessageId: number | null; jumpToMessage: (messageId: number) => void } {
  const { showToast } = useToast();
  const [highlightedMessageId, setHighlightedMessageId] = useState<number | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const findFrameRef = useRef<number | null>(null);
  const fetchingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
      if (findFrameRef.current !== null) cancelAnimationFrame(findFrameRef.current);
    };
  }, []);

  const showNotFound = useCallback(() => showToast("원문을 찾을 수 없어요.", "error"), [showToast]);

  const highlight = useCallback((messageId: number) => {
    if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
    setHighlightedMessageId(messageId);
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedMessageId(null);
    }, HIGHLIGHT_DURATION_MS);
  }, []);

  const scrollAndHighlightWhenRendered = useCallback(
    (messageId: number) => {
      let framesLeft = MAX_FIND_FRAMES;
      const tryScroll = () => {
        findFrameRef.current = null;
        if (!mountedRef.current) return;
        const list = listRef.current;
        const target = list?.querySelector<HTMLElement>(`[data-chat-message-id="${messageId}"]`);
        if (list && target) {
          scrollToCenter(list, target);
          highlight(messageId);
          return;
        }
        if (framesLeft <= 0) {
          showNotFound();
          return;
        }
        framesLeft -= 1;
        findFrameRef.current = requestAnimationFrame(tryScroll);
      };
      tryScroll();
    },
    [highlight, listRef, showNotFound],
  );

  const jumpToMessage = useCallback(
    (messageId: number) => {
      if (fetchingRef.current || isPrependPending()) return;
      if (findFrameRef.current !== null) cancelAnimationFrame(findFrameRef.current);

      if (isLoaded(messageId)) {
        scrollAndHighlightWhenRendered(messageId);
        return;
      }

      fetchingRef.current = true;
      beginPrepend();
      void loadUntilMessage(messageId)
        .then((result) => {
          if (!mountedRef.current || result === "busy") return;
          if (result === "found") scrollAndHighlightWhenRendered(messageId);
          else showNotFound();
        })
        .finally(() => {
          fetchingRef.current = false;
        });
    },
    [beginPrepend, isLoaded, isPrependPending, loadUntilMessage, scrollAndHighlightWhenRendered, showNotFound],
  );

  return { highlightedMessageId, jumpToMessage };
}

/**
 * 목록 안에서만 움직여 원문을 가운데에 둔다. scrollIntoView 는 바깥 문서까지 움직인다.
 * 부드럽게 움직이면 첫 몇 프레임은 아직 바닥 근처라, 그사이 사진이 로드되면 useStayAtBottom 이
 * 바닥으로 도로 끌어내린다. 그래서 한 번에 옮긴다.
 */
function scrollToCenter(list: HTMLElement, target: HTMLElement): void {
  const listRect = list.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const top =
    list.scrollTop + (targetRect.top - listRect.top) - (list.clientHeight - targetRect.height) / 2;
  list.scrollTop = Math.max(0, top);
}
