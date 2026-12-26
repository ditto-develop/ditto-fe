import { describe, expect, it } from "vitest";

import { containsBlockedCommentContent } from "@/features/quiz-comment/lib/commentFilter";

describe("containsBlockedCommentContent", () => {
  it.each([
    "아무도 나를 찾지 않는 시간이라 좋아요",
    "2026년 12월 3주차에 풀었어요",
    "오후 3시 10분이 제일 졸려요",
    "1등 하고 싶어요 100%",
    "난 자고 싶어요",
    "다시 발표했어요",
    "정액제가 편해요",
    "호로록 마셔요",
    "애자일하게 일해요",
    "새끼손가락 걸고 약속",
    "최고 환율이래요",
  ])("평범한 문장은 통과한다: %s", (content) => {
    expect(containsBlockedCommentContent(content)).toBe(false);
  });

  it.each([
    "제 번호는 010-1234-5678이에요",
    "010 1234 5678 로 연락 주세요",
    "01012345678",
    "+82 10-1234-5678",
  ])("휴대폰 번호를 막는다: %s", (content) => {
    expect(containsBlockedCommentContent(content)).toBe(true);
  });

  it.each(["인스타 @ditto_pics 팔로우", "@abc 로 디엠 주세요"])("@아이디를 막는다: %s", (content) => {
    expect(containsBlockedCommentContent(content)).toBe(true);
  });

  it.each(["https://example.com", "여기 봐 bit-ly.com/abc", "메일 ditto@gmail.com"])(
    "링크를 막는다: %s",
    (content) => {
      expect(containsBlockedCommentContent(content)).toBe(true);
    },
  );

  it.each(["몇 시 불 꺼요", "오늘 몇 시 에 봐요"])("한 글자 낱말이 이어져도 금칙어와 똑같지 않으면 둔다: %s", (content) => {
    expect(containsBlockedCommentContent(content)).toBe(false);
  });

  it.each(["시발", "시 발", "진짜 시 발", "진짜 병신 같아", "미친 년"])("금칙어를 막는다: %s", (content) => {
    expect(containsBlockedCommentContent(content)).toBe(true);
  });
});
