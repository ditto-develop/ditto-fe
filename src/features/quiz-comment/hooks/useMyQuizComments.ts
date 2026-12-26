"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getMyQuizComments, markAllQuizCommentsSeen } from "@/features/quiz-comment/api/quizCommentApi";
import { notifyQuizCommentSeen } from "@/features/quiz-comment/lib/newActivitySignal";
import type { MyQuizComment } from "@/features/quiz-comment/model/types";
import { describeError } from "@/shared/lib/api/apiError";

type MyQuizCommentsState = {
  comments: MyQuizComment[];
  page: number;
  hasNext: boolean;
  loaded: boolean;
};

const INITIAL_STATE: MyQuizCommentsState = { comments: [], page: 0, hasNext: false, loaded: false };

/**
 * 내가 남긴 댓글·답글(기획 QC-07). 20개씩 페이지로 받는다.
 * 새 반응 표시는 화면에 있는 동안 그대로 두고, 화면을 떠날 때 모두 본 것으로 남긴다(서버 문서 '새 반응').
 */
export function useMyQuizComments() {
  const [state, setState] = useState<MyQuizCommentsState>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const loadingMore = useRef(false);
  const everLoaded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    getMyQuizComments(0)
      .then((result) => {
        if (cancelled) return;
        everLoaded.current = true;
        setState({ comments: result.comments, page: 0, hasNext: result.hasNext, loaded: true });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[useMyQuizComments] 조회 실패:", describeError(err));
        setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  useEffect(
    () => () => {
      if (!everLoaded.current) return;
      markAllQuizCommentsSeen()
        .then(notifyQuizCommentSeen)
        .catch(() => undefined);
    },
    [],
  );

  const loadMore = useCallback(() => {
    if (!state.hasNext || loadingMore.current) return;
    loadingMore.current = true;
    const nextPage = state.page + 1;
    getMyQuizComments(nextPage)
      .then((result) =>
        setState((previous) => {
          const seen = new Set(previous.comments.map((comment) => comment.commentId));
          return {
            comments: [...previous.comments, ...result.comments.filter((comment) => !seen.has(comment.commentId))],
            page: nextPage,
            hasNext: result.hasNext,
            loaded: true,
          };
        }),
      )
      .catch((err: unknown) => console.error("[useMyQuizComments] 다음 페이지 실패:", describeError(err)))
      .finally(() => {
        loadingMore.current = false;
      });
  }, [state.hasNext, state.page]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  return { ...state, loading, error, loadMore, reload };
}
