"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/context/ToastContext";
import { blockMember, deleteQuizComment } from "@/features/quiz-comment/api/quizCommentApi";
import type { UseQuizCommentsResult } from "@/features/quiz-comment/hooks/useQuizComments";
import type { QuizComment } from "@/features/quiz-comment/model/types";
import { QuizCommentAuthorSheet } from "@/features/quiz-comment/ui/QuizCommentAuthorSheet";
import type { QuizCommentItemActions } from "@/features/quiz-comment/ui/QuizCommentItem";
import { QuizCommentMenuSheet } from "@/features/quiz-comment/ui/QuizCommentMenuSheet";
import { trackEvent } from "@/shared/lib/analytics";
import { describeError } from "@/shared/lib/api/apiError";
import { AlertModal } from "@/shared/ui";

type QuizCommentMenusParams = {
  list: Pick<UseQuizCommentsResult, "dropComment" | "reload">;
};

/**
 * 댓글 ⋯ 메뉴(QC-03)와 작성자 프로필 시트(QC-04). 칸에 붙일 핸들러와 화면에 띄울 시트를 함께 돌려준다.
 * 신고는 기존 신고 화면으로 보내고 마치면 이 화면으로 돌아온다(ReportContainer 의 returnTo).
 */
export function useQuizCommentMenus({ list }: QuizCommentMenusParams) {
  const router = useRouter();
  const { showToast } = useToast();
  const [menuFor, setMenuFor] = useState<QuizComment | null>(null);
  const [blockFor, setBlockFor] = useState<QuizComment | null>(null);
  const [authorOf, setAuthorOf] = useState<number | null>(null);
  const [working, setWorking] = useState(false);

  const report = (comment: QuizComment) => {
    if (!comment.author) return;
    const returnTo = `${window.location.pathname}${window.location.search}`;
    const query = new URLSearchParams({
      userId: String(comment.author.memberId),
      source: "quiz-comment",
      quizCommentId: String(comment.commentId),
      returnTo,
    });
    setMenuFor(null);
    router.push(`/report?${query.toString()}`);
  };

  const remove = async (comment: QuizComment) => {
    setMenuFor(null);
    if (working) return;
    setWorking(true);
    try {
      await deleteQuizComment(comment.commentId);
      list.dropComment(comment.commentId);
      showToast("댓글을 지웠어요", "default");
    } catch (err: unknown) {
      console.error("[useQuizCommentMenus] 지우기 실패:", describeError(err));
      showToast("댓글을 지우지 못했어요. 다시 시도해 주세요.", "error");
    } finally {
      setWorking(false);
    }
  };

  const block = async (comment: QuizComment) => {
    setBlockFor(null);
    if (!comment.author || working) return;
    setWorking(true);
    try {
      await blockMember(comment.author.memberId);
      showToast(`${comment.author.nickname}님을 차단했어요`, "default");
      // 차단 관계인 사람의 댓글은 서버가 빼거나 '볼 수 없는 댓글'로 준다. 목록을 새로 받는다.
      list.reload();
    } catch (err: unknown) {
      console.error("[useQuizCommentMenus] 차단 실패:", describeError(err));
      showToast("차단하지 못했어요. 다시 시도해 주세요.", "error");
    } finally {
      setWorking(false);
    }
  };

  const actions: Pick<QuizCommentItemActions, "onMenu" | "onAuthor"> = {
    onMenu: setMenuFor,
    onAuthor: (comment) => {
      if (comment.isMine) {
        router.push("/profile");
        return;
      }
      trackEvent("quiz_comment_profile_open", {});
      setAuthorOf(comment.commentId);
    },
  };

  const overlays = (
    <>
      {menuFor && (
        <QuizCommentMenuSheet
          nickname={menuFor.author?.nickname ?? ""}
          isMine={menuFor.isMine}
          onReport={() => report(menuFor)}
          onBlock={() => {
            setBlockFor(menuFor);
            setMenuFor(null);
          }}
          onDelete={() => remove(menuFor)}
          onClose={() => setMenuFor(null)}
        />
      )}
      {authorOf !== null && <QuizCommentAuthorSheet commentId={authorOf} onClose={() => setAuthorOf(null)} />}
      <AlertModal
        isOpen={blockFor !== null}
        title={`${blockFor?.author?.nickname ?? ""}님을 차단할까요?`}
        message="서로 댓글이 보이지 않고 매칭도 되지 않아요. 설정 > 차단 목록에서 풀 수 있어요."
        confirmParams={{ text: "차단하기", onClick: () => blockFor && block(blockFor), isDestructive: true }}
        cancelParams={{ text: "취소", onClick: () => setBlockFor(null) }}
        onClose={() => setBlockFor(null)}
      />
    </>
  );

  return { actions, overlays };
}
