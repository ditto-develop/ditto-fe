"use client";

import { useEffect, useRef } from "react";

import { markQuizCommentSeen } from "@/features/quiz-comment/api/quizCommentApi";
import { refreshNewReactionCountAfterSeen } from "@/features/quiz-comment/lib/newReactionCountStore";
import type { QuizComment } from "@/features/quiz-comment/model/types";
import { describeError } from "@/shared/lib/api/apiError";

/**
 * 댓글 화면에 보인 대화 중 내가 쓴 댓글·답글이 있는 대화를 본 것으로 남긴다(기획 QC-07 '확인 처리').
 * 결과 화면·알림·내 댓글 어디서 들어와도 같다. 대화마다 한 번만 보낸다.
 */
export function useMarkConversationsSeen(comments: QuizComment[]): void {
  const markedRootIds = useRef(new Set<number>());

  useEffect(() => {
    const rootIds = comments
      .filter((comment) => isParticipated(comment) && !markedRootIds.current.has(comment.commentId))
      .map((comment) => comment.commentId);
    if (rootIds.length === 0) return;
    rootIds.forEach((rootId) => markedRootIds.current.add(rootId));

    // 하나가 실패해도 나머지는 반영됐으니 숫자는 다시 읽는다.
    Promise.allSettled(rootIds.map((rootId) => markQuizCommentSeen(rootId))).then((results) => {
      results.forEach((result, index) => {
        if (result.status === "rejected") {
          console.error(`[useMarkConversationsSeen] 확인 처리 실패 rootId=${rootIds[index]}:`, describeError(result.reason));
        }
      });
      refreshNewReactionCountAfterSeen();
    });
  }, [comments]);
}

function isParticipated(comment: QuizComment): boolean {
  return comment.isMine || comment.replies.some((reply) => reply.isMine);
}
