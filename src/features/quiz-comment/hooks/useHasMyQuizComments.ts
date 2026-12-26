"use client";

import { useEffect, useState } from "react";

import { getMyQuizComments } from "@/features/quiz-comment/api/quizCommentApi";
import { describeError } from "@/shared/lib/api/apiError";

/** 기록 탭 '내가 남긴 댓글' 줄은 내 댓글이 하나라도 있을 때만 보인다(기획 QC-06). 한 칸만 물어 본다. */
export function useHasMyQuizComments(enabled: boolean): boolean {
  const [hasComments, setHasComments] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    getMyQuizComments(0, 1)
      .then(({ comments }) => {
        if (!cancelled) setHasComments(comments.length > 0);
      })
      .catch((err: unknown) => console.error("[useHasMyQuizComments] 조회 실패:", describeError(err)));
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return enabled && hasComments;
}
