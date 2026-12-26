"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getMyQuizComments, markAllQuizCommentsSeen } from "@/features/quiz-comment/api/quizCommentApi";
import { appendPage } from "@/features/quiz-comment/lib/commentList";
import { refreshNewReactionCountAfterSeen } from "@/features/quiz-comment/lib/newReactionCountStore";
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
  const openingConversation = useRef(false);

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

  // 정리 함수는 첫 렌더의 state 를 보므로 받은 적이 있는지는 ref 로 본다.
  useEffect(() => {
    const markAllSeenOnLeave = () => {
      if (!everLoaded.current || openingConversation.current) return;
      markAllQuizCommentsSeen()
        .then(refreshNewReactionCountAfterSeen)
        .catch((err: unknown) => console.error("[useMyQuizComments] 모두 확인 처리 실패:", describeError(err)));
    };
    return markAllSeenOnLeave;
  }, []);

  /** 칸을 눌러 그 대화로 갈 때 부른다. 뒤로 오면 다른 칸의 새 반응 표시가 남아 있어야 해서 이때는 확인 처리하지 않는다. */
  const keepNewMarksWhileOpening = useCallback(() => {
    openingConversation.current = true;
  }, []);

  const loadMore = useCallback(() => {
    if (!state.hasNext || loadingMore.current) return;
    loadingMore.current = true;
    const nextPage = state.page + 1;
    getMyQuizComments(nextPage)
      .then((result) =>
        setState((previous) => ({
          comments: appendPage(previous.comments, result.comments),
          page: nextPage,
          hasNext: result.hasNext,
          loaded: true,
        })),
      )
      .catch((err: unknown) => console.error("[useMyQuizComments] 다음 페이지 실패:", describeError(err)))
      .finally(() => {
        loadingMore.current = false;
      });
  }, [state.hasNext, state.page]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  return { ...state, loading, error, loadMore, reload, keepNewMarksWhileOpening };
}
