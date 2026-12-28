import type {
  CreateQuizCommentRequest,
  MyQuizCommentsResponse,
  QuizComment,
  QuizCommentAuthorProfile,
  QuizCommentNewReactionCount,
  QuizCommentReactionCount,
  QuizCommentReactionType,
  QuizCommentReactorGroup,
  QuizCommentsResponse,
  QuizCommentSummariesResponse,
} from "@/features/quiz-comment/model/types";
import { externalApiFetch } from "@/shared/lib/api/externalClient";

/* 퀴즈 결과 댓글 API(서버 IMP-4, ditto-server #432). 오류 코드는 `QUIZ_COMMENT_ERROR_CODE`. */

export const QUIZ_COMMENT_PAGE_SIZE = 20;

export function getQuizCommentSummaries(quizSetId: number): Promise<QuizCommentSummariesResponse> {
  return externalApiFetch<QuizCommentSummariesResponse>(
    `/api/v1/quiz-history/${quizSetId}/comment-summaries`,
  );
}

export function getQuizComments(
  quizSetId: number,
  quizId: number,
  cursor: number | null,
): Promise<QuizCommentsResponse> {
  const query = new URLSearchParams({ size: String(QUIZ_COMMENT_PAGE_SIZE) });
  if (cursor !== null) query.set("cursor", String(cursor));
  return externalApiFetch<QuizCommentsResponse>(
    `/api/v1/quiz-history/${quizSetId}/quizzes/${quizId}/comments?${query.toString()}`,
  );
}

export function createQuizComment(
  quizSetId: number,
  quizId: number,
  request: CreateQuizCommentRequest,
): Promise<QuizComment> {
  return externalApiFetch<QuizComment>(`/api/v1/quiz-history/${quizSetId}/quizzes/${quizId}/comments`, {
    method: "POST",
    body: request,
  });
}

export function deleteQuizComment(commentId: number): Promise<null> {
  return externalApiFetch<null>(`/api/v1/quiz-comments/${commentId}`, { method: "DELETE" });
}

/** 누르거나 취소한 뒤 그 댓글의 공감 목록 전체를 돌려준다. */
export function setQuizCommentReaction(
  commentId: number,
  type: QuizCommentReactionType,
  reacted: boolean,
): Promise<QuizCommentReactionCount[]> {
  return externalApiFetch<QuizCommentReactionCount[]>(
    `/api/v1/quiz-comments/${commentId}/reactions/${type}`,
    { method: reacted ? "PUT" : "DELETE" },
  );
}

/** 한 번 이상 눌린 종류만 온다. */
export function getQuizCommentReactors(commentId: number): Promise<QuizCommentReactorGroup[]> {
  return externalApiFetch<QuizCommentReactorGroup[]>(`/api/v1/quiz-comments/${commentId}/reactions`);
}

export function getQuizCommentAuthorProfile(commentId: number): Promise<QuizCommentAuthorProfile> {
  return externalApiFetch<QuizCommentAuthorProfile>(`/api/v1/quiz-comments/${commentId}/author-profile`);
}

export function getMyQuizComments(page: number, size = QUIZ_COMMENT_PAGE_SIZE): Promise<MyQuizCommentsResponse> {
  return externalApiFetch<MyQuizCommentsResponse>(`/api/v1/users/me/quiz-comments?page=${page}&size=${size}`);
}

export function getQuizCommentNewReactionCount(): Promise<QuizCommentNewReactionCount> {
  return externalApiFetch<QuizCommentNewReactionCount>("/api/v1/users/me/quiz-comments/new-reaction-count");
}

/** 내 댓글 화면을 떠날 때 부른다. 들어올 때 부르면 새 반응 표시를 보기도 전에 지운다. */
export function markAllQuizCommentsSeen(): Promise<null> {
  return externalApiFetch<null>("/api/v1/users/me/quiz-comments/seen", { method: "PUT" });
}

/** 답글 id 를 넘겨도 서버가 그 대화의 첫 댓글 기준으로 남긴다. 내가 참여하지 않은 대화면 403. */
export function markQuizCommentSeen(commentId: number): Promise<null> {
  return externalApiFetch<null>(`/api/v1/quiz-comments/${commentId}/seen`, { method: "PUT" });
}

