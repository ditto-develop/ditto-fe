import { describe, expect, it } from "vitest";

import {
  CHAT_END_QUESTION_VERSION,
  INITIAL_ONE_ON_ONE_FORM,
  selectMeetingStatus,
  toOneOnOneMissingMessage,
  toOneOnOneReviewBody,
  toReviewQuestions,
} from "@/features/rating/model/reviewQuestions";
import type { ChatEndType, OneOnOneReviewFormValue, ReviewMatchType } from "@/features/rating/model/types";

function questionsOf(endType: ChatEndType | null, questionVersion: number | null = CHAT_END_QUESTION_VERSION) {
  return toReviewQuestions({ matchType: "PERSONAL", questionVersion, endType });
}

function formOf(overrides: Partial<OneOnOneReviewFormValue>): OneOnOneReviewFormValue {
  return { ...INITIAL_ONE_ON_ONE_FORM, rating: 4, ...overrides };
}

describe("toReviewQuestions", () => {
  it.each([
    ["SELF_LEFT", true, false],
    ["EXPIRED", false, true],
    ["PARTNER_LEFT", false, false],
    ["UNKNOWN", false, false],
  ] as const)("%s 평가의 문항", (endType, asksExitReason, asksWantsToContinue) => {
    expect(questionsOf(endType)).toEqual({
      version: CHAT_END_QUESTION_VERSION,
      asksExitReason,
      asksWantsToContinue,
    });
  });

  it.each([null, 1, 3])("문항 버전이 %s 이면 종료 유형이 와도 기존 문항이다", (version) => {
    expect(questionsOf("SELF_LEFT", version)).toEqual({
      version: null,
      asksExitReason: false,
      asksWantsToContinue: false,
    });
  });

  it("그룹 평가는 버전이 와도 바뀌지 않는다", () => {
    const matchType: ReviewMatchType = "GROUP";
    expect(
      toReviewQuestions({ matchType, questionVersion: CHAT_END_QUESTION_VERSION, endType: "SELF_LEFT" }).version,
    ).toBeNull();
  });
});

describe("toOneOnOneReviewBody", () => {
  it("직접 종료는 나간 이유만 싣고 만남 상태를 지어내지 않는다", () => {
    expect(toOneOnOneReviewBody(questionsOf("SELF_LEFT"), formOf({ exitReason: "NO_TOPIC", comment: "  " }))).toEqual({
      questionVersion: 2,
      exitReason: "NO_TOPIC",
      rating: 4,
      comment: null,
    });
  });

  it("'아니요'(false)도 답으로 싣는다", () => {
    expect(
      toOneOnOneReviewBody(questionsOf("EXPIRED"), formOf({ meetingStatus: "CHAT_ONLY", wantsToContinue: false })),
    ).toEqual({ questionVersion: 2, meetingStatus: "CHAT_ONLY", wantsToContinue: false, rating: 4, comment: null });
  });

  it("만료라도 채팅만 한 것이 아니면 지속 의향을 묻지도 싣지도 않는다", () => {
    const body = toOneOnOneReviewBody(
      questionsOf("EXPIRED"),
      formOf({ meetingStatus: "MET", wantsToContinue: true }),
    );
    expect(body).toEqual({ questionVersion: 2, meetingStatus: "MET", rating: 4, comment: null });
  });

  it("상대 종료에서는 채팅만 했어도 지속 의향 없이 낸다", () => {
    expect(toOneOnOneReviewBody(questionsOf("PARTNER_LEFT"), formOf({ meetingStatus: "CHAT_ONLY" }))).toEqual({
      questionVersion: 2,
      meetingStatus: "CHAT_ONLY",
      rating: 4,
      comment: null,
    });
  });

  it("기존 문항으로 낸 답에는 버전을 싣지 않는다", () => {
    expect(
      toOneOnOneReviewBody(questionsOf(null, null), formOf({ meetingStatus: "CHAT_ONLY", comment: " 좋았어요 " })),
    ).toEqual({ meetingStatus: "CHAT_ONLY", rating: 4, comment: "좋았어요" });
  });

  it("필수 답이 비면 만들지 않는다", () => {
    expect(toOneOnOneReviewBody(questionsOf("SELF_LEFT"), formOf({ meetingStatus: "MET" }))).toBeNull();
    expect(toOneOnOneReviewBody(questionsOf("EXPIRED"), formOf({ meetingStatus: "CHAT_ONLY" }))).toBeNull();
    expect(toOneOnOneReviewBody(questionsOf("EXPIRED"), formOf({ meetingStatus: "MET", rating: 0 }))).toBeNull();
  });
});

describe("selectMeetingStatus", () => {
  it("채팅만 했어요에서 벗어나면 지속 의향을 지우고, 돌아와도 되살리지 않는다", () => {
    const answered = formOf({ meetingStatus: "CHAT_ONLY", wantsToContinue: true });
    const moved = selectMeetingStatus(answered, "MET");
    expect(moved.wantsToContinue).toBeNull();
    expect(selectMeetingStatus(moved, "CHAT_ONLY").wantsToContinue).toBeNull();
  });
});

describe("toOneOnOneMissingMessage", () => {
  it("빠진 문항을 이름으로 알려 준다", () => {
    expect(toOneOnOneMissingMessage(questionsOf("SELF_LEFT"), INITIAL_ONE_ON_ONE_FORM)).toBe(
      "나간 이유와 별점은 필수로 선택해야 해요.",
    );
    expect(toOneOnOneMissingMessage(questionsOf("EXPIRED"), formOf({ meetingStatus: "CHAT_ONLY" }))).toBe(
      "대화를 더 이어가고 싶었는지 선택해 주세요.",
    );
    expect(toOneOnOneMissingMessage(questionsOf("EXPIRED"), INITIAL_ONE_ON_ONE_FORM)).toBe(
      "친해진 정도와 별점은 필수로 선택해야 해요.",
    );
  });
});
