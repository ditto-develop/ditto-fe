import type { MyQuizComment } from "@/features/quiz-comment/model/types";
import { matchingTypeLabel } from "@/features/records/lib/recordFormat";

/**
 * "1:1 · 12월 4주차". 내 댓글 응답에는 주 시작일이 없고 서버 운영 주(year·month·week)만 온다.
 * 달을 함께 써서 다른 달의 같은 번호 주와 헷갈리지 않게 한다(기록 화면 QA 1119 와 같은 이유).
 */
export function formatMyCommentMeta(comment: Pick<MyQuizComment, "matchingType" | "month" | "week">): string {
  return `${matchingTypeLabel(comment.matchingType)} · ${comment.month}월 ${comment.week}주차`;
}

/** 내 답글 칸의 머리 줄. 답글이 아니면 null. */
export function replyContextLabel(comment: Pick<MyQuizComment, "parentCommentId" | "parentAuthorNickname">): string | null {
  if (comment.parentCommentId === null) return null;
  return comment.parentAuthorNickname
    ? `${comment.parentAuthorNickname}님 댓글에 남긴 답글`
    : "삭제된 댓글에 남긴 답글";
}

/** "새 답글 2 · 새 공감 3". 0 인 쪽은 뺀다. 둘 다 0 이면 null. */
export function formatNewRepliesAndReactions(newReplyCount: number, newReactionCount: number): string | null {
  const parts = [
    newReplyCount > 0 ? `새 답글 ${newReplyCount}` : null,
    newReactionCount > 0 ? `새 공감 ${newReactionCount}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** 99 를 넘으면 "99+". */
export function formatBadgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}
