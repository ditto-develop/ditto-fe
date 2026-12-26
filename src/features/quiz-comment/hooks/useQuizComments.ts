"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getQuizComments } from "@/features/quiz-comment/api/quizCommentApi";
import {
  appendPage,
  containsComment,
  insertComment,
  removeComment,
  replaceReactions,
} from "@/features/quiz-comment/lib/commentList";
import type { QuizComment, QuizCommentReactionCount } from "@/features/quiz-comment/model/types";
import { describeError, getApiErrorCode } from "@/shared/lib/api/apiError";

/** 알림으로 연 댓글을 찾으려고 더 불러올 최대 페이지 수. */
const TARGET_SEARCH_PAGE_LIMIT = 5;

/** 열 때 받은 댓글을 찾은 결과. gone 은 끝까지 받았는데 없을 때(지워졌거나 가려짐), beyondSearch 는 더 아래에 있을 수 있을 때. */
export type QuizCommentTargetSearch = "found" | "gone" | "beyondSearch";

type QuizCommentsState = {
  comments: QuizComment[];
  commentCount: number;
  nextCursor: number | null;
  loaded: boolean;
};

const INITIAL_STATE: QuizCommentsState = { comments: [], commentCount: 0, nextCursor: null, loaded: false };

export type UseQuizCommentsResult = QuizCommentsState & {
  loading: boolean;
  loadingMore: boolean;
  /** 첫 페이지를 못 받았을 때의 서버 오류 코드. 네트워크 오류는 빈 문자열이다. null 이면 오류 없음. */
  errorCode: string | null;
  /** 열 때 받은 commentId 를 찾은 결과. 아직 찾는 중이거나 대상이 없으면 null. */
  targetSearch: QuizCommentTargetSearch | null;
  reload: () => void;
  loadMore: () => void;
  addComment: (created: QuizComment) => void;
  dropComment: (commentId: number) => void;
  setReactions: (commentId: number, reactions: QuizCommentReactionCount[]) => void;
};

/**
 * 문항 하나의 댓글 목록. 20개씩 커서로 이어 받는다.
 * `targetCommentId` 가 있으면(알림·내 댓글에서 옴) 그 댓글이 나올 때까지 몇 페이지 더 받는다.
 */
export function useQuizComments(
  quizSetId: number,
  quizId: number,
  targetCommentId: number | null,
): UseQuizCommentsResult {
  const [state, setState] = useState<QuizCommentsState>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [targetSearch, setTargetSearch] = useState<QuizCommentTargetSearch | null>(null);
  const [version, setVersion] = useState(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorCode(null);

    const loadUntilTarget = async () => {
      let page = await getQuizComments(quizSetId, quizId, null);
      let comments = page.comments;
      let searched = 1;
      while (
        targetCommentId !== null &&
        !containsComment(comments, targetCommentId) &&
        page.nextCursor !== null &&
        searched < TARGET_SEARCH_PAGE_LIMIT
      ) {
        page = await getQuizComments(quizSetId, quizId, page.nextCursor);
        comments = appendPage(comments, page.comments);
        searched += 1;
      }
      return { comments, commentCount: page.commentCount, nextCursor: page.nextCursor };
    };

    loadUntilTarget()
      .then((next) => {
        if (cancelled) return;
        setState({ ...next, loaded: true });
        setTargetSearch(targetCommentId === null ? null : searchResultOf(next, targetCommentId));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error("[useQuizComments] 조회 실패:", describeError(err));
        setErrorCode(getApiErrorCode(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [quizSetId, quizId, targetCommentId, version]);

  const loadMore = useCallback(() => {
    const cursor = state.nextCursor;
    if (cursor === null || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    getQuizComments(quizSetId, quizId, cursor)
      .then((page) =>
        setState((previous) => ({
          ...previous,
          comments: appendPage(previous.comments, page.comments),
          commentCount: page.commentCount,
          nextCursor: page.nextCursor,
        })),
      )
      // 다음 페이지 실패는 목록을 그대로 두고, 다시 스크롤하면 또 시도한다.
      .catch((err: unknown) => console.error("[useQuizComments] 다음 페이지 실패:", describeError(err)))
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [quizSetId, quizId, state.nextCursor]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const addComment = useCallback((created: QuizComment) => {
    setState((previous) => {
      const comments = insertComment(previous.comments, created);
      if (comments === previous.comments) return previous;
      return { ...previous, comments, commentCount: previous.commentCount + 1 };
    });
  }, []);

  const dropComment = useCallback((commentId: number) => {
    setState((previous) => ({
      ...previous,
      comments: removeComment(previous.comments, commentId),
      commentCount: Math.max(0, previous.commentCount - 1),
    }));
  }, []);

  const setReactions = useCallback((commentId: number, reactions: QuizCommentReactionCount[]) => {
    setState((previous) => ({ ...previous, comments: replaceReactions(previous.comments, commentId, reactions) }));
  }, []);

  return {
    ...state,
    loading,
    loadingMore,
    errorCode,
    targetSearch,
    reload,
    loadMore,
    addComment,
    dropComment,
    setReactions,
  };
}

function searchResultOf(
  loaded: Pick<QuizCommentsState, "comments" | "nextCursor">,
  targetCommentId: number,
): QuizCommentTargetSearch {
  if (containsComment(loaded.comments, targetCommentId)) return "found";
  return loaded.nextCursor === null ? "gone" : "beyondSearch";
}
