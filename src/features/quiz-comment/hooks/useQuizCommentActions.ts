"use client";

import { useCallback, useRef, useState } from "react";

import { useToast } from "@/context/ToastContext";
import { createQuizComment, setQuizCommentReaction } from "@/features/quiz-comment/api/quizCommentApi";
import type { UseQuizCommentsResult } from "@/features/quiz-comment/hooks/useQuizComments";
import { QUIZ_COMMENT_ERROR_CODE } from "@/features/quiz-comment/model/errorCodes";
import { QUIZ_COMMENT_PLACEHOLDER } from "@/features/quiz-comment/model/placeholders";
import type { QuizComment, QuizCommentReactionType } from "@/features/quiz-comment/model/types";
import type { QuizCommentSubmitResult } from "@/features/quiz-comment/ui/QuizCommentComposer";
import { trackEvent } from "@/shared/lib/analytics";
import { describeError, getApiErrorCode } from "@/shared/lib/api/apiError";

/** 서버 오류 코드 → 안내 문구. 없는 코드는 호출부의 기본 문구를 쓴다. */
const ERROR_MESSAGE: Record<string, string> = {
  [QUIZ_COMMENT_ERROR_CODE.NOT_OPEN]: "결과가 공개된 뒤에 남길 수 있어요",
  [QUIZ_COMMENT_ERROR_CODE.NOT_PARTICIPANT]: "이 퀴즈를 끝까지 푼 사람만 남길 수 있어요",
  [QUIZ_COMMENT_ERROR_CODE.TOO_FREQUENT]: "조금 뒤에 다시 남겨주세요",
  [QUIZ_COMMENT_ERROR_CODE.NOT_SHOWN]: QUIZ_COMMENT_PLACEHOLDER.DELETED,
  [QUIZ_COMMENT_ERROR_CODE.NOT_FOUND]: QUIZ_COMMENT_PLACEHOLDER.DELETED,
  [QUIZ_COMMENT_ERROR_CODE.UNAVAILABLE]: QUIZ_COMMENT_PLACEHOLDER.UNAVAILABLE,
};

/** 답글을 달던 댓글이 그사이 사라졌다는 오류. 목록을 새로 받아 답글 대상도 풀리게 한다. */
const TARGET_GONE_CODES = new Set<string>([
  QUIZ_COMMENT_ERROR_CODE.NOT_SHOWN,
  QUIZ_COMMENT_ERROR_CODE.NOT_FOUND,
  QUIZ_COMMENT_ERROR_CODE.UNAVAILABLE,
]);

type PendingWrite = { content: string; parentCommentId: number | null; requestId: string };

type QuizCommentActionsParams = {
  quizSetId: number;
  quizId: number;
  list: Pick<UseQuizCommentsResult, "addComment" | "setReactions" | "reload">;
  /** 답글을 달 댓글. null 이면 첫 댓글을 쓴다. */
  replyTo: QuizComment | null;
  onWritten: (created: QuizComment) => void;
};

/**
 * 댓글 쓰기와 공감. 쓰기는 요청 키(requestId)를 실어 네트워크가 끊겨 다시 눌러도 하나만 생기게 한다.
 * 같은 내용으로 다시 보내면 같은 키를 쓰고, 내용이 바뀌면 새 키를 만든다(서버는 키가 같으면 처음 댓글을 돌려준다).
 */
export function useQuizCommentActions({ quizSetId, quizId, list, replyTo, onWritten }: QuizCommentActionsParams) {
  const { showToast } = useToast();
  const pendingWrite = useRef<PendingWrite | null>(null);
  const [reactingIds, setReactingIds] = useState<ReadonlySet<number>>(new Set());
  const { addComment, setReactions, reload } = list;

  const submit = useCallback(
    async (content: string): Promise<QuizCommentSubmitResult> => {
      const parentCommentId = replyTo?.commentId ?? null;
      const previous = pendingWrite.current;
      const requestId =
        previous && previous.content === content && previous.parentCommentId === parentCommentId
          ? previous.requestId
          : createRequestId();
      pendingWrite.current = { content, parentCommentId, requestId };

      try {
        const created = await createQuizComment(quizSetId, quizId, {
          content,
          requestId,
          ...(parentCommentId !== null ? { parentCommentId } : {}),
        });
        pendingWrite.current = null;
        addComment(created);
        trackEvent("quiz_comment_write", { is_reply: parentCommentId !== null });
        onWritten(created);
        return { submitted: true };
      } catch (err: unknown) {
        console.error("[useQuizCommentActions] 댓글 쓰기 실패:", describeError(err));
        const code = getApiErrorCode(err);
        // 사라진 댓글에 답글을 달던 중이면 목록을 새로 받는다(답글 대상은 화면에서 풀린다).
        if (TARGET_GONE_CODES.has(code)) reload();
        return {
          submitted: false,
          errorMessage: ERROR_MESSAGE[code] ?? "댓글을 남기지 못했어요. 다시 시도해 주세요.",
        };
      }
    },
    [quizSetId, quizId, replyTo, addComment, onWritten, reload],
  );

  // 공감은 댓글마다 응답을 기다린다. 기다리는 댓글은 다시 누를 수 없어 켜기·끄기 요청이 섞이지 않는다.
  const react = useCallback(
    async (comment: QuizComment, type: QuizCommentReactionType, turnOn: boolean) => {
      const { commentId } = comment;
      setReactingIds((ids) => new Set(ids).add(commentId));
      try {
        const reactions = await setQuizCommentReaction(commentId, type, turnOn);
        setReactions(commentId, reactions);
        trackEvent("quiz_comment_react", { reaction: type, on: turnOn });
      } catch (err: unknown) {
        console.error("[useQuizCommentActions] 공감 실패:", describeError(err));
        showToast(ERROR_MESSAGE[getApiErrorCode(err)] ?? "공감을 남기지 못했어요.", "error");
      } finally {
        setReactingIds((ids) => {
          const next = new Set(ids);
          next.delete(commentId);
          return next;
        });
      }
    },
    [setReactions, showToast],
  );

  return { submit, react, reactingIds };
}

/** 서버 한도 64자 안. randomUUID 가 없는 옛 웹뷰는 시각과 난수로 만든다. */
function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
