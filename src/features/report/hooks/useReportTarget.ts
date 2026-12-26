"use client";

import { useEffect, useState } from "react";

import { getQuizCommentReportTarget, getReportTarget } from "@/features/report/api/reportApi";
import type { ReportTarget } from "@/features/report/model/types";

type UseReportTargetResult = {
  target: ReportTarget | null;
  loading: boolean;
  error: boolean;
};

/**
 * 신고 대상 표시. 댓글 신고는 매칭 후보가 아닌 사람이 대부분이라 `/users/{id}/profile`(후보·성사만 열림)이
 * 403 이다. 그래서 댓글 작성자 프로필로 가져온다.
 */
export function useReportTarget(userId: number, quizCommentId?: number): UseReportTargetResult {
  const [target, setTarget] = useState<ReportTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    // reportedMemberId는 int64다. 라우트 세그먼트가 숫자가 아니면 호출하지 않는다.
    if (!Number.isFinite(userId)) {
      setLoading(false);
      setError(true);
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError(false);

    const load =
      quizCommentId !== undefined ? getQuizCommentReportTarget(quizCommentId) : getReportTarget(userId);
    load
      .then((data) => {
        if (active) setTarget(data);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userId, quizCommentId]);

  return { target, loading, error };
}
