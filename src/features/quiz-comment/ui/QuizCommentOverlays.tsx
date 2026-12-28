"use client";

import type { QuizCommentMenus } from "@/features/quiz-comment/hooks/useQuizCommentMenus";
import { QuizCommentAuthorSheet } from "@/features/quiz-comment/ui/QuizCommentAuthorSheet";
import { QuizCommentMenuSheet } from "@/features/quiz-comment/ui/QuizCommentMenuSheet";
import { QuizCommentReactorsSheet } from "@/features/quiz-comment/ui/QuizCommentReactorsSheet";
import { AlertModal } from "@/shared/ui";

/** 댓글 화면 위에 뜨는 ⋯ 메뉴 시트, 차단 확인, 작성자 프로필 시트, 공감한 사람 시트. */
export function QuizCommentOverlays({ menus }: { menus: QuizCommentMenus }) {
  const { menuTarget, blockTarget, authorSheetCommentId, reactorsTarget } = menus;
  return (
    <>
      {menuTarget && (
        <QuizCommentMenuSheet
          nickname={menuTarget.author?.nickname ?? ""}
          isMine={menuTarget.isMine}
          onReport={() => menus.report(menuTarget)}
          onBlock={() => menus.askBlock(menuTarget)}
          onDelete={() => menus.remove(menuTarget)}
          onClose={menus.closeMenu}
        />
      )}
      {authorSheetCommentId !== null && (
        <QuizCommentAuthorSheet commentId={authorSheetCommentId} onClose={menus.closeAuthorSheet} />
      )}
      {reactorsTarget && (
        <QuizCommentReactorsSheet
          commentId={reactorsTarget.commentId}
          initialType={reactorsTarget.type}
          onClose={menus.closeReactorsSheet}
        />
      )}
      <AlertModal
        isOpen={blockTarget !== null}
        title={`${blockTarget?.author?.nickname ?? ""}님을 차단할까요?`}
        message="서로 댓글이 보이지 않고 매칭도 되지 않아요. 설정 > 차단 목록에서 풀 수 있어요."
        confirmParams={{ text: "차단하기", onClick: () => blockTarget && menus.block(blockTarget), isDestructive: true }}
        cancelParams={{ text: "취소", onClick: menus.cancelBlock }}
        onClose={menus.cancelBlock}
      />
    </>
  );
}
