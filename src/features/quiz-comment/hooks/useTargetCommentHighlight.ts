"use client";

import { useEffect, useRef, useState } from "react";

import type { QuizCommentTargetSearch } from "@/features/quiz-comment/hooks/useQuizComments";

/** 알림으로 연 댓글을 강조해 두는 시간. */
const HIGHLIGHT_MS = 2000;

/**
 * 열 때 받은 댓글을 찾으면 그 자리로 스크롤해 잠깐 강조한다. 지워졌으면 한 번 알린다.
 * 찾을 페이지 한도를 넘었으면(더 아래 있을 수 있음) 알리지 않고 맨 위를 보인다. 강조 중인 댓글 id 를 돌려준다.
 */
export function useTargetCommentHighlight(
  targetSearch: QuizCommentTargetSearch | null,
  targetCommentId: number | null,
  onGone: () => void,
): number | null {
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (targetSearch === null || targetCommentId === null || handled.current) return;
    handled.current = true;
    if (targetSearch === "gone") onGone();
    if (targetSearch !== "found") return;
    document.querySelector(`[data-comment-id="${targetCommentId}"]`)?.scrollIntoView({ block: "center" });
    setHighlightedId(targetCommentId);
  }, [targetSearch, targetCommentId, onGone]);

  useEffect(() => {
    if (highlightedId === null) return undefined;
    const timer = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  return highlightedId;
}
