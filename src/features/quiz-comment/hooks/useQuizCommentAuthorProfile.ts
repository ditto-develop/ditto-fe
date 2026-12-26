"use client";

import { useEffect, useState } from "react";

import { getQuizCommentAuthorProfile } from "@/features/quiz-comment/api/quizCommentApi";
import { QUIZ_COMMENT_ERROR_CODE } from "@/features/quiz-comment/model/errorCodes";
import type { QuizCommentAuthorProfile } from "@/features/quiz-comment/model/types";
import { describeError, getApiErrorCode } from "@/shared/lib/api/apiError";

export type QuizCommentAuthorProfileState =
  | { status: "loading" }
  | { status: "loaded"; data: QuizCommentAuthorProfile }
  | { status: "error"; message: string };

/** 댓글 작성자 프로필(기획 QC-04). 차단 관계면 서버가 막아 '볼 수 없는 프로필'로 보인다. */
export function useQuizCommentAuthorProfile(commentId: number): QuizCommentAuthorProfileState {
  const [state, setState] = useState<QuizCommentAuthorProfileState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    getQuizCommentAuthorProfile(commentId)
      .then((data) => {
        if (!cancelled) setState({ status: "loaded", data });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[useQuizCommentAuthorProfile] 조회 실패:", describeError(err));
        const unavailable = getApiErrorCode(err) === QUIZ_COMMENT_ERROR_CODE.UNAVAILABLE;
        setState({ status: "error", message: unavailable ? "볼 수 없는 프로필이에요" : "프로필을 불러오지 못했어요" });
      });
    return () => {
      cancelled = true;
    };
  }, [commentId]);

  return state;
}
