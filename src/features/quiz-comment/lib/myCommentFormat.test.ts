import { describe, expect, it } from "vitest";

import {
  formatBadgeCount,
  formatMyCommentMeta,
  formatNewRepliesAndReactions,
  replyContextLabel,
} from "@/features/quiz-comment/lib/myCommentFormat";

describe("formatMyCommentMeta", () => {
  it("매칭 종류와 달·주를 함께 쓴다", () => {
    expect(formatMyCommentMeta({ matchingType: "ONE_TO_ONE", month: 12, week: 4 })).toBe("1:1 · 12월 4주차");
    expect(formatMyCommentMeta({ matchingType: "GROUP", month: 1, week: 1 })).toBe("그룹 · 1월 1주차");
  });
});

describe("replyContextLabel", () => {
  it("첫 댓글이면 없다", () => {
    expect(replyContextLabel({ parentCommentId: null, parentAuthorNickname: null })).toBeNull();
  });

  it("답글이면 원 댓글 작성자를, 지워졌으면 삭제된 댓글이라고 쓴다", () => {
    expect(replyContextLabel({ parentCommentId: 1, parentAuthorNickname: "새벽산책" })).toBe(
      "새벽산책님 댓글에 남긴 답글",
    );
    expect(replyContextLabel({ parentCommentId: 1, parentAuthorNickname: null })).toBe("삭제된 댓글에 남긴 답글");
  });
});

describe("formatNewRepliesAndReactions", () => {
  it("0 인 쪽은 뺀다", () => {
    expect(formatNewRepliesAndReactions(2, 3)).toBe("새 답글 2 · 새 공감 3");
    expect(formatNewRepliesAndReactions(0, 3)).toBe("새 공감 3");
    expect(formatNewRepliesAndReactions(1, 0)).toBe("새 답글 1");
    expect(formatNewRepliesAndReactions(0, 0)).toBeNull();
  });
});

describe("formatBadgeCount", () => {
  it("99 를 넘으면 99+", () => {
    expect(formatBadgeCount(99)).toBe("99");
    expect(formatBadgeCount(100)).toBe("99+");
  });
});
