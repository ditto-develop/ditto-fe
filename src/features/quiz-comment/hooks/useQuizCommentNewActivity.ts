"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  getMyQuizComments,
  getQuizCommentNewActivityCount,
} from "@/features/quiz-comment/api/quizCommentApi";
import { subscribeQuizCommentSeen } from "@/features/quiz-comment/lib/newActivitySignal";
import { describeError } from "@/shared/lib/api/apiError";
import { useOnAppResume } from "@/shared/lib/hooks/useOnAppResume";

/**
 * 확인하지 않은 답글·공감 수. 하단 '기록' 탭 점과 기록 탭 '내가 남긴 댓글' 줄이 쓴다(기획 QC-06).
 * 화면을 열 때와 앱으로 돌아올 때 다시 읽는다. `enabled` 가 false 면(플래그 꺼짐) 부르지 않고 0 이다.
 */
export function useQuizCommentNewActivityCount(enabled: boolean): number {
  const [count, setCount] = useState(0);
  // 본 것으로 남기는 요청과 숫자 조회가 겹칠 수 있다. 가장 나중에 보낸 조회의 답만 쓴다.
  const latestRequest = useRef(0);

  const refresh = useCallback(() => {
    if (!enabled) return;
    const request = ++latestRequest.current;
    getQuizCommentNewActivityCount()
      .then((result) => {
        if (request === latestRequest.current) setCount(result.count);
      })
      // 점 하나로 화면을 막을 일은 아니다. 실패하면 직전 값을 둔다.
      .catch((err: unknown) => console.error("[useQuizCommentNewActivityCount] 조회 실패:", describeError(err)));
  }, [enabled]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => subscribeQuizCommentSeen(refresh), [refresh]);

  useOnAppResume(refresh);

  return enabled ? count : 0;
}

/** 기록 탭 줄은 내가 남긴 댓글이 하나라도 있을 때만 보인다. 한 칸만 물어 본다. */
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
