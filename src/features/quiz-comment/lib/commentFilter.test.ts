import { describe, expect, it } from "vitest";

import { containsBlockedCommentContent } from "@/features/quiz-comment/lib/commentFilter";

describe("containsBlockedCommentContent", () => {
  it.each([
    "아무도 나를 찾지 않는 시간이라 좋아요",
    "2026년 12월 3주차에 풀었어요",
    "오후 3시 10분이 제일 졸려요",
    "1등 하고 싶어요 100%",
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

  it("금칙어를 막는다", () => {
    expect(containsBlockedCommentContent("시 발")).toBe(true);
  });
});
