import { describe, expect, it } from "vitest";

import {
  appendPage,
  insertComment,
  removeComment,
  replaceReactions,
} from "@/features/quiz-comment/lib/commentList";
import type { QuizComment } from "@/features/quiz-comment/model/types";

function comment(commentId: number, overrides: Partial<QuizComment> = {}): QuizComment {
  return {
    commentId,
    parentCommentId: null,
    status: "NORMAL",
    content: `댓글 ${commentId}`,
    author: { memberId: commentId, nickname: `회원${commentId}`, profileImageUrl: null },
    authorChoice: { choiceId: 1, content: "오후 3시" },
    isMine: false,
    createdAt: "2026-12-26 10:00:00",
    reactions: [],
    replies: [],
    ...overrides,
  };
}

const reply = (commentId: number, parentCommentId: number) => comment(commentId, { parentCommentId });

describe("insertComment", () => {
  it("새 댓글은 맨 위에 둔다", () => {
    expect(insertComment([comment(1)], comment(2)).map((item) => item.commentId)).toEqual([2, 1]);
  });

  it("새 답글은 그 댓글의 답글 맨 아래에 둔다", () => {
    const list = [comment(1, { replies: [reply(2, 1)] })];
    expect(insertComment(list, reply(3, 1))[0].replies.map((item) => item.commentId)).toEqual([2, 3]);
  });

  it("같은 요청 키로 돌아온 이미 있는 댓글은 다시 넣지 않는다", () => {
    const list = [comment(1)];
    expect(insertComment(list, comment(1))).toBe(list);
  });
});

describe("removeComment", () => {
  it("답글이 없는 댓글은 뺀다", () => {
    expect(removeComment([comment(1), comment(2)], 1).map((item) => item.commentId)).toEqual([2]);
  });

  it("답글이 남은 댓글은 삭제된 자리로 남긴다", () => {
    const [left] = removeComment([comment(1, { replies: [reply(2, 1)] })], 1);
    expect(left.status).toBe("DELETED");
    expect(left.content).toBeNull();
    expect(left.replies).toHaveLength(1);
  });

  it("지워진 댓글의 마지막 답글을 지우면 자리도 뺀다", () => {
    const list = [comment(1, { status: "DELETED", content: null, replies: [reply(2, 1)] })];
    expect(removeComment(list, 2)).toEqual([]);
  });

  it("살아 있는 댓글의 답글만 지우면 댓글은 남는다", () => {
    const [left] = removeComment([comment(1, { replies: [reply(2, 1)] })], 2);
    expect(left.status).toBe("NORMAL");
    expect(left.replies).toEqual([]);
  });
});

describe("replaceReactions", () => {
  it("그 댓글의 공감만 바꾼다", () => {
    const reactions = [{ type: "ME_TOO" as const, emoji: "🙌", label: "나도요", count: 1, reactedByMe: true }];
    const [first, second] = replaceReactions([comment(1), comment(2)], 2, reactions);
    expect(first.reactions).toEqual([]);
    expect(second.reactions).toEqual(reactions);
  });
});

describe("appendPage", () => {
  it("이미 보인 댓글은 다음 페이지에서 거른다", () => {
    expect(appendPage([comment(3), comment(2)], [comment(2), comment(1)]).map((item) => item.commentId)).toEqual([
      3, 2, 1,
    ]);
  });
});
