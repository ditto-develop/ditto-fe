import { toSubmitComment, toSubmitReviewBody } from "@/features/rating/api/reviewApi";
import { toMissingRequiredMessage } from "@/features/rating/model/labels";
import type {
  MeetingStatus,
  MemberReview,
  OneOnOneReviewFormValue,
  SubmitReviewBody,
} from "@/features/rating/model/types";

/**
 * 1:1 평가가 무엇을 묻는지(1월 실험 B). 기획·계약은 ditto-server 위키 `기획서`·`be-req`.
 *
 * | 종료 유형 | 1번 문항 | 추가 문항 |
 * |---|---|---|
 * | SELF_LEFT | 나간 이유 | 없음 |
 * | EXPIRED | 만남 상태 | '채팅만 했어요'면 지속 의향 |
 * | PARTNER_LEFT·UNKNOWN | 만남 상태 | 없음 |
 *
 * 서버가 실험 문항 버전을 내려준 평가만 바뀐다. 버전이 없거나 다르면 기존 문항 그대로다 —
 * 그래서 FE 를 먼저 배포해도 화면이 바뀌지 않고, 실험은 서버가 버전을 내려주는 순간 시작한다.
 */
export const CHAT_END_QUESTION_VERSION = 2;

export interface ReviewQuestions {
  /** 제출에 실을 문항 버전. null 이면 기존 문항이다. */
  version: number | null;
  asksExitReason: boolean;
  /** '채팅만 했어요'를 고르면 지속 의향을 이어서 묻는가. */
  asksWantsToContinue: boolean;
}

export const INITIAL_ONE_ON_ONE_FORM: OneOnOneReviewFormValue = {
  meetingStatus: null,
  rating: 0,
  comment: "",
  exitReason: null,
  wantsToContinue: null,
};

export function toReviewQuestions(
  review: Pick<MemberReview, "matchType" | "questionVersion" | "endType">,
): ReviewQuestions {
  if (review.matchType !== "PERSONAL" || review.questionVersion !== CHAT_END_QUESTION_VERSION) {
    return { version: null, asksExitReason: false, asksWantsToContinue: false };
  }
  return {
    version: CHAT_END_QUESTION_VERSION,
    asksExitReason: review.endType === "SELF_LEFT",
    asksWantsToContinue: review.endType === "EXPIRED",
  };
}

/** 지금 답으로 지속 의향 문항이 펼쳐져 있는가. */
export function showsWantsToContinue(
  questions: ReviewQuestions,
  form: Pick<OneOnOneReviewFormValue, "meetingStatus">,
): boolean {
  return questions.asksWantsToContinue && form.meetingStatus === "CHAT_ONLY";
}

/** 만남 상태를 바꾼다. 지속 의향 문항이 접히면 고른 값도 지워, 다시 펼쳤을 때 새로 고르게 한다. */
export function selectMeetingStatus(
  form: OneOnOneReviewFormValue,
  meetingStatus: MeetingStatus,
): OneOnOneReviewFormValue {
  return {
    ...form,
    meetingStatus,
    wantsToContinue: meetingStatus === "CHAT_ONLY" ? form.wantsToContinue : null,
  };
}

/** 비활성 CTA를 눌렀을 때 빠진 필수 항목. 다 채웠으면 null. */
export function toOneOnOneMissingMessage(
  questions: ReviewQuestions,
  form: OneOnOneReviewFormValue,
): string | null {
  const missingRating = form.rating <= 0;

  if (questions.asksExitReason) {
    if (form.exitReason === null) {
      return missingRating ? "나간 이유와 별점은 필수로 선택해야 해요." : "나간 이유는 필수로 선택해야 해요.";
    }
    return missingRating ? "별점은 필수로 선택해야 해요." : null;
  }

  if (showsWantsToContinue(questions, form) && form.wantsToContinue === null) {
    return missingRating
      ? "대화를 더 이어가고 싶었는지와 별점을 선택해 주세요."
      : "대화를 더 이어가고 싶었는지 선택해 주세요.";
  }

  return toMissingRequiredMessage(form);
}

/** 화면 입력값 → 요청 바디. 필수 답이 비었으면 null. 묻지 않은 문항의 값은 싣지 않는다(실으면 서버가 거절한다). */
export function toOneOnOneReviewBody(
  questions: ReviewQuestions,
  form: OneOnOneReviewFormValue,
): SubmitReviewBody | null {
  if (toOneOnOneMissingMessage(questions, form) !== null) return null;

  if (questions.version !== null && questions.asksExitReason && form.exitReason !== null) {
    return {
      questionVersion: questions.version,
      exitReason: form.exitReason,
      rating: form.rating,
      comment: toSubmitComment(form.comment),
    };
  }

  if (form.meetingStatus === null) return null;
  const body = toSubmitReviewBody({ ...form, meetingStatus: form.meetingStatus });
  if (questions.version === null) return body;
  return {
    questionVersion: questions.version,
    ...body,
    ...(showsWantsToContinue(questions, form) && form.wantsToContinue !== null
      ? { wantsToContinue: form.wantsToContinue }
      : {}),
  };
}
