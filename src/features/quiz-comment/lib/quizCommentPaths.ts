import type { QuizCommentEntry } from "@/shared/lib/analytics/events";

const QUIZ_COMMENTS_BASE_PATH = "/records/comments/";

export const MY_QUIZ_COMMENTS_PATH = "/records/my-comments/";
export const MY_PROFILE_PATH = "/profile";
const RECORDS_PATH = "/records";

/** 신고에서 돌아올 댓글 화면 주소만 받는다(열린 리다이렉트 방지). */
const QUIZ_COMMENTS_RETURN_PATTERN = /^\/records\/comments\/?\?[\w=&]+$/;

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
  return `${QUIZ_COMMENTS_BASE_PATH}?${query.toString()}`;
}

/** 댓글 신고 화면. 신고를 마치면 returnTo(지금 댓글 화면)로 돌아온다. */
export function quizCommentReportPath(params: {
  reportedMemberId: number;
  quizCommentId: number;
  returnTo: string;
}): string {
  const query = new URLSearchParams({
    userId: String(params.reportedMemberId),
    source: "quiz-comment",
    quizCommentId: String(params.quizCommentId),
    returnTo: params.returnTo,
  });
  return `/report?${query.toString()}`;
}

/** 신고 화면이 받은 returnTo 가 댓글 화면이면 그대로, 아니면 기록 탭. */
export function toQuizCommentsReturnPath(returnTo: string | null): string {
  return returnTo && QUIZ_COMMENTS_RETURN_PATTERN.test(returnTo) ? returnTo : RECORDS_PATH;
}

export function quizRecordPath(quizSetId: number): string {
  return `${RECORDS_PATH}/${quizSetId}`;
}

export function toQuizCommentEntry(value: string | null): QuizCommentEntry {
  return value === "result" || value === "my_comments" ? value : "link";
}
