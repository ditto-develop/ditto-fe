import type { QuizComment, QuizCommentReactionCount } from "@/features/quiz-comment/model/types";

/*
 * 댓글 목록을 서버에 다시 묻지 않고 고치는 순수 함수들. 첫 댓글 → 답글 한 단계뿐이다.
 */

export function containsComment(comments: QuizComment[], commentId: number): boolean {
  return comments.some(
    (comment) =>
      comment.commentId === commentId || comment.replies.some((reply) => reply.commentId === commentId),
  );
}

/** 새 댓글은 맨 위(최신순), 새 답글은 그 댓글의 답글 맨 아래(쓴 순)에 둔다. */
export function insertComment(comments: QuizComment[], created: QuizComment): QuizComment[] {
  if (containsComment(comments, created.commentId)) return comments;
  if (created.parentCommentId === null) return [created, ...comments];
  return comments.map((comment) =>
    comment.commentId === created.parentCommentId
      ? { ...comment, replies: [...comment.replies, created] }
      : comment,
  );
}

/**
 * 내가 지운 댓글을 목록에 반영한다. 서버 규칙과 같게, 답글이 남은 첫 댓글은 '삭제된 댓글이에요' 자리로 남기고
 * 답글이 없으면 뺀다. 지워진 첫 댓글의 마지막 답글을 지우면 첫 댓글 자리도 함께 뺀다.
 */
export function removeComment(comments: QuizComment[], commentId: number): QuizComment[] {
  return comments.flatMap((comment) => {
    if (comment.commentId === commentId) {
      return comment.replies.length > 0 ? [toDeleted(comment)] : [];
    }
    const replies = comment.replies.filter((reply) => reply.commentId !== commentId);
    if (replies.length === comment.replies.length) return [comment];
    if (replies.length === 0 && comment.status !== "NORMAL") return [];
    return [{ ...comment, replies }];
  });
}

export function replaceReactions(
  comments: QuizComment[],
  commentId: number,
  reactions: QuizCommentReactionCount[],
): QuizComment[] {
  return comments.map((comment) => (comment.commentId === commentId ? { ...comment, reactions } : comment));
}

/** 서버 페이지를 이어 붙인다. 그사이 새 댓글·새 반응으로 순서가 밀려 이미 받은 칸이 다시 올 수 있어 거른다. */
export function appendPage<T extends { commentId: number }>(comments: T[], page: T[]): T[] {
  const loadedIds = new Set(comments.map((comment) => comment.commentId));
  return [...comments, ...page.filter((comment) => !loadedIds.has(comment.commentId))];
}

function toDeleted(comment: QuizComment): QuizComment {
  return { ...comment, status: "DELETED", content: null, author: null, authorChoice: null, reactions: [] };
}
