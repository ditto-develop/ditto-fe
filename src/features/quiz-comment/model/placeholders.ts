import type { QuizCommentDisplayStatus } from "@/features/quiz-comment/model/types";

/** NORMAL 이 아닌 댓글 자리에 쓰는 문구(서버 `QuizCommentDisplayStatus`). 같은 뜻의 토스트도 이 문구를 쓴다. */
export const QUIZ_COMMENT_PLACEHOLDER: Record<Exclude<QuizCommentDisplayStatus, "NORMAL">, string> = {
  DELETED: "삭제된 댓글이에요",
  HIDDEN: "운영 정책에 따라 가려진 댓글이에요",
  UNAVAILABLE: "볼 수 없는 댓글이에요",
};
