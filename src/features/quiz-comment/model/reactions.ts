import type { QuizCommentReactionType } from "@/features/quiz-comment/model/types";

export type QuizCommentReactionOption = {
  type: QuizCommentReactionType;
  emoji: string;
  label: string;
};

/** 서버 `QuizCommentReactionType` 선언 순서와 같다. 공감 고르기 메뉴는 이 순서로 그린다. */
export const QUIZ_COMMENT_REACTIONS: readonly QuizCommentReactionOption[] = [
  { type: "ME_TOO", emoji: "🙌", label: "나도요" },
  { type: "FUNNY", emoji: "😂", label: "웃겨요" },
  { type: "TOUCHING", emoji: "🥹", label: "뭉클해요" },
  { type: "CURIOUS", emoji: "👀", label: "궁금해요" },
];
