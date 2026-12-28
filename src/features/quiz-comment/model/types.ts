import type { ExternalPublicProfile, IntroNoteAnswer } from "@/features/profile/api/profileApi";

/**
 * 퀴즈 결과 댓글(IMP-4) 서버 계약. 정본은 ditto-server `api/.../quizcomment/dto/*.kt`(#432)와
 * 서버 `docs/domains/quizcomment.md` 다.
 */

import type { QuizMatchingType } from "@/features/records/model/types";

/** 서버 `QuizCommentReactionType`. 선언 순서가 화면 순서다. */
export type QuizCommentReactionType = "ME_TOO" | "FUNNY" | "TOUCHING" | "CURIOUS";

/**
 * 보는 사람 기준 상태. NORMAL 이 아니면 content·author·authorChoice 가 null 이고 화면은 자리 문구만 그린다.
 * DELETED 지웠거나 탈퇴, HIDDEN 운영 정책으로 가림, UNAVAILABLE 나와 차단 관계인 사람이 씀.
 */
export type QuizCommentDisplayStatus = "NORMAL" | "DELETED" | "HIDDEN" | "UNAVAILABLE";

export type QuizCommentAuthor = {
  memberId: number;
  nickname: string;
  profileImageUrl: string | null;
};

export type QuizCommentChoice = {
  choiceId: number;
  content: string;
};

/** 한 번 이상 눌린 공감만 화면 순서대로 온다. */
export type QuizCommentReactionCount = {
  type: QuizCommentReactionType;
  emoji: string;
  label: string;
  count: number;
  reactedByMe: boolean;
};

/** 첫 댓글이면 공감과 답글이 붙고, 답글이면 둘 다 빈 목록이다. 시각은 yyyy-MM-dd HH:mm:ss. */
export type QuizComment = {
  commentId: number;
  parentCommentId: number | null;
  status: QuizCommentDisplayStatus;
  content: string | null;
  author: QuizCommentAuthor | null;
  authorChoice: QuizCommentChoice | null;
  isMine: boolean;
  createdAt: string;
  reactions: QuizCommentReactionCount[];
  replies: QuizComment[];
};

/** GET /quiz-history/{quizSetId}/quizzes/{quizId}/comments. 첫 댓글은 최신순, 답글은 쓴 순이다. */
export type QuizCommentsResponse = {
  comments: QuizComment[];
  /** 답글까지 센 수. 지운·가린·차단 관계 댓글은 빠진다. */
  commentCount: number;
  nextCursor: number | null;
};

export type CreateQuizCommentRequest = {
  content: string;
  parentCommentId?: number;
  /** 같은 키로 다시 오면 서버는 처음 만든 댓글을 돌려준다(네트워크 재시도 중복 방지). */
  requestId: string;
};

/** 결과 화면 문항별 한 줄. */
export type QuizCommentSummary = {
  quizId: number;
  commentCount: number;
  reactions: QuizCommentReactionCount[];
  reactionCount: number;
};

export type QuizCommentSummariesResponse = {
  summaries: QuizCommentSummary[];
};

export type QuizCommentLatestReply = {
  commentId: number;
  nickname: string;
  content: string;
  createdAt: string;
};

/** 같은 대화에 내 댓글이 여러 개면 답글 수·최근 답글·새 반응 수는 모두 같은 값이다. */
export type MyQuizComment = {
  commentId: number;
  parentCommentId: number | null;
  /** 내 답글이 달린 댓글의 작성자. 그 댓글이 지워졌으면 null. */
  parentAuthorNickname: string | null;
  quizSetId: number;
  year: number;
  month: number;
  week: number;
  matchingType: QuizMatchingType;
  quizId: number;
  question: string;
  myChoice: QuizCommentChoice | null;
  status: QuizCommentDisplayStatus;
  content: string | null;
  createdAt: string;
  replyCount: number;
  latestReply: QuizCommentLatestReply | null;
  /** 답글 칸이면 빈 목록이다. */
  reactions: QuizCommentReactionCount[];
  newReplyCount: number;
  /** 답글 칸이면 0 이다. */
  newReactionCount: number;
};

/** 새 반응이 있는 것을 먼저(최근 반응순), 나머지는 최근에 쓴 순이다. */
export type MyQuizCommentsResponse = {
  comments: MyQuizComment[];
  hasNext: boolean;
};

/** 기록 탭 점. 확인하지 않은 답글과 공감의 합이다. */
export type QuizCommentNewReactionCount = {
  count: number;
};

/** 공감 한 종류와 누른 사람들(최근 순, ditto-server #434). */
export type QuizCommentReactorGroup = {
  type: QuizCommentReactionType;
  emoji: string;
  label: string;
  reactors: QuizCommentReactor[];
};

/** 탈퇴 보존 기간 중인 회원은 닉네임·사진이 null 이다. */
export type QuizCommentReactor = {
  nickname: string | null;
  profileImageUrl: string | null;
  isMe: boolean;
};

/** 댓글 작성자 프로필. 서버가 공개 프로필·소개 노트 응답을 그대로 쓴다. 매칭 후보에게 보이는 만큼만 온다. */
export type QuizCommentAuthorProfile = {
  profile: ExternalPublicProfile;
  introNotes: { answers: IntroNoteAnswer[] };
};
