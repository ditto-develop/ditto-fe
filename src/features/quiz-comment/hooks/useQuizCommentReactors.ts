"use client";

import { useEffect, useState } from "react";

import { getQuizCommentReactors } from "@/features/quiz-comment/api/quizCommentApi";
import { QUIZ_COMMENT_ERROR_CODE } from "@/features/quiz-comment/model/errorCodes";
import { QUIZ_COMMENT_PLACEHOLDER } from "@/features/quiz-comment/model/placeholders";
import type { QuizCommentReactorGroup } from "@/features/quiz-comment/model/types";
import { describeError, getApiErrorCode } from "@/shared/lib/api/apiError";

export type QuizCommentReactorsState =
  | { status: "loading" }
  | { status: "loaded"; data: QuizCommentReactorGroup[] }
  | { status: "error"; message: string };

/** 공감 칩을 길게 눌렀을 때 보여 줄 누른 사람 목록. */
export function useQuizCommentReactors(commentId: number): QuizCommentReactorsState {
  const [state, setState] = useState<QuizCommentReactorsState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    getQuizCommentReactors(commentId)
      .then((data) => {
        if (!cancelled) setState({ status: "loaded", data });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[useQuizCommentReactors] 조회 실패:", describeError(err));
        setState({ status: "error", message: errorMessageOf(getApiErrorCode(err)) });
      });
    return () => {
      cancelled = true;
    };
  }, [commentId]);

  return state;
}

function errorMessageOf(code: string): string {
  if (code === QUIZ_COMMENT_ERROR_CODE.UNAVAILABLE) return QUIZ_COMMENT_PLACEHOLDER.UNAVAILABLE;
  if (code === QUIZ_COMMENT_ERROR_CODE.NOT_SHOWN || code === QUIZ_COMMENT_ERROR_CODE.NOT_FOUND) {
    return QUIZ_COMMENT_PLACEHOLDER.DELETED;
  }
  return "공감한 사람을 불러오지 못했어요";
}
