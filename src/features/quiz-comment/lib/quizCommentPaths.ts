import type { QuizCommentEntry } from "@/shared/lib/analytics/events";

type QuizCommentsPathParams = {
  quizSetId: number;
  quizId: number;
  /** 열자마자 보여 줄 댓글(답글이어도 된다). */
  commentId?: number;
  from?: Exclude<QuizCommentEntry, "link">;
};

/**
 * 댓글 화면 주소. 서버 알림 딥링크(`/records/comments/?quizSetId&quizId&commentId`)와 같은 모양이다.
 * 동적 세그먼트 대신 쿼리를 쓰는 이유는 신고 화면(`app/report/page.tsx`)과 같다.
 */
export function quizCommentsPath({ quizSetId, quizId, commentId, from }: QuizCommentsPathParams): string {
  const query = new URLSearchParams({ quizSetId: String(quizSetId), quizId: String(quizId) });
  if (commentId !== undefined) query.set("commentId", String(commentId));
  if (from) query.set("from", from);
  return `/records/comments/?${query.toString()}`;
}

export const MY_QUIZ_COMMENTS_PATH = "/records/my-comments/";

export function toQuizCommentEntry(value: string | null): QuizCommentEntry {
  return value === "result" || value === "my_comments" ? value : "link";
}
