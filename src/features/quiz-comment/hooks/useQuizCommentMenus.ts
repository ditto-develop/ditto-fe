"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/context/ToastContext";
import { deleteQuizComment } from "@/features/quiz-comment/api/quizCommentApi";
import type { UseQuizCommentsResult } from "@/features/quiz-comment/hooks/useQuizComments";
import { MY_PROFILE_PATH, quizCommentReportPath } from "@/features/quiz-comment/lib/quizCommentPaths";
import type { QuizComment, QuizCommentReactionType } from "@/features/quiz-comment/model/types";
import type { QuizCommentItemActions } from "@/features/quiz-comment/ui/QuizCommentItem";
import { blockUser } from "@/features/settings/api/settingsApi";
import { trackEvent } from "@/shared/lib/analytics";
import { describeError } from "@/shared/lib/api/apiError";

type QuizCommentMenusParams = {
  list: Pick<UseQuizCommentsResult, "dropComment" | "reload">;
};

/**
 * 댓글 ⋯ 메뉴(QC-03), 작성자 프로필 시트(QC-04), 공감한 사람 시트의 상태와 동작. 그리는 건 QuizCommentOverlays 다.
 * 신고는 기존 신고 화면으로 보내고 마치면 이 화면으로 돌아온다(신고 화면의 returnTo).
 */
export function useQuizCommentMenus({ list }: QuizCommentMenusParams) {
  const router = useRouter();
  const { showToast } = useToast();
  const [menuTarget, setMenuTarget] = useState<QuizComment | null>(null);
  const [blockTarget, setBlockTarget] = useState<QuizComment | null>(null);
  const [authorSheetCommentId, setAuthorSheetCommentId] = useState<number | null>(null);
  const [reactorsTarget, setReactorsTarget] = useState<ReactorsTarget | null>(null);
  const [mutating, setMutating] = useState(false);

  const report = (comment: QuizComment) => {
    if (!comment.author) return;
    setMenuTarget(null);
    router.push(
      quizCommentReportPath({
        reportedMemberId: comment.author.memberId,
        quizCommentId: comment.commentId,
        returnTo: `${window.location.pathname}${window.location.search}`,
      }),
    );
  };

  const remove = async (comment: QuizComment) => {
    setMenuTarget(null);
    if (mutating) return;
    setMutating(true);
    try {
      await deleteQuizComment(comment.commentId);
      list.dropComment(comment.commentId);
      showToast("댓글을 지웠어요", "default");
    } catch (err: unknown) {
      console.error("[useQuizCommentMenus] 지우기 실패:", describeError(err));
      showToast("댓글을 지우지 못했어요. 다시 시도해 주세요.", "error");
    } finally {
      setMutating(false);
    }
  };

  const block = async (comment: QuizComment) => {
    setBlockTarget(null);
    if (!comment.author || mutating) return;
    setMutating(true);
    try {
      await blockUser(comment.author.memberId);
      showToast(`${comment.author.nickname}님을 차단했어요`, "default");
      // 차단 관계인 사람의 댓글은 서버가 빼거나 '볼 수 없는 댓글'로 준다. 목록을 새로 받는다.
      list.reload();
    } catch (err: unknown) {
      console.error("[useQuizCommentMenus] 차단 실패:", describeError(err));
      showToast("차단하지 못했어요. 다시 시도해 주세요.", "error");
    } finally {
      setMutating(false);
    }
  };

  const actions: Pick<QuizCommentItemActions, "onMenu" | "onAuthor" | "onShowReactors"> = {
    onMenu: setMenuTarget,
    onShowReactors: (comment, type) => {
      trackEvent("quiz_comment_reactors_open", { reaction: type });
      setReactorsTarget({ commentId: comment.commentId, type });
    },
    onAuthor: (comment) => {
      if (comment.isMine) {
        router.push(MY_PROFILE_PATH);
        return;
      }
      trackEvent("quiz_comment_profile_open", {});
      setAuthorSheetCommentId(comment.commentId);
    },
  };

  const askBlock = (comment: QuizComment) => {
    setBlockTarget(comment);
    setMenuTarget(null);
  };

  return {
    actions,
    menuTarget,
    blockTarget,
    authorSheetCommentId,
    reactorsTarget,
    report,
    remove,
    block,
    askBlock,
    closeMenu: () => setMenuTarget(null),
    cancelBlock: () => setBlockTarget(null),
    closeAuthorSheet: () => setAuthorSheetCommentId(null),
    closeReactorsSheet: () => setReactorsTarget(null),
  };
}

type ReactorsTarget = { commentId: number; type: QuizCommentReactionType };

export type QuizCommentMenus = ReturnType<typeof useQuizCommentMenus>;
