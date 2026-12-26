"use client";

import { useEffect, useState } from "react";

import { getQuizCommentSummaries } from "@/features/quiz-comment/api/quizCommentApi";
import type { QuizCommentSummary } from "@/features/quiz-comment/model/types";
import { describeError } from "@/shared/lib/api/apiError";
import { useOnAppResume } from "@/shared/lib/hooks/useOnAppResume";

/**
 * 결과 화면 문항별 댓글 한 줄. `enabled` 가 false 면(공개 전, 플래그 꺼짐) 부르지 않는다.
 * 실패하면 null 로 두고 화면은 줄을 그리지 않는다. 앱으로 돌아오면 다시 읽는다.
 */
export function useQuizCommentSummaries(
  quizSetId: number,
  enabled: boolean,
): Map<number, QuizCommentSummary> | null {
  const [summaries, setSummaries] = useState<Map<number, QuizCommentSummary> | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    getQuizCommentSummaries(quizSetId)
      .then(({ summaries: list }) => {
        if (!cancelled) setSummaries(new Map(list.map((summary) => [summary.quizId, summary])));
      })
      .catch((err: unknown) => {
        console.error("[useQuizCommentSummaries] 조회 실패:", describeError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [quizSetId, enabled, version]);

  useOnAppResume(() => setVersion((value) => value + 1));

  return enabled ? summaries : null;
}
