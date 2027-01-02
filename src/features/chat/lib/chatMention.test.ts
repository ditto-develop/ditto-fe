import { describe, expect, it } from "vitest";

import { moveMentions, splitMentions, trimDraft } from "@/features/chat/lib/chatMention";

const sumin = { memberId: 7, start: 3, end: 6 };
const text = "안녕 @수민 반가워요";

describe("moveMentions", () => {
  it("언급 앞을 고치면 자리를 옮기고 뒤를 고치면 그대로 둔다", () => {
    expect(moveMentions(text, `${text}!`, [sumin])).toEqual([sumin]);
    expect(moveMentions(text, `😀 ${text}`, [sumin])).toEqual([{ memberId: 7, start: 6, end: 9 }]);
    expect(moveMentions(text, text.slice(3), [sumin])).toEqual([{ memberId: 7, start: 0, end: 3 }]);
  });

  it("언급에 바로 이어 쓰거나 바로 앞에 써도 남긴다", () => {
    expect(moveMentions("@수민", "@수민아", [{ memberId: 7, start: 0, end: 3 }])).toEqual([
      { memberId: 7, start: 0, end: 3 },
    ]);
    expect(moveMentions("@수민", "야@수민", [{ memberId: 7, start: 0, end: 3 }])).toEqual([
      { memberId: 7, start: 1, end: 4 },
    ]);
  });

  it("닉네임 일부를 지우거나 통째로 바꾸면 뺀다", () => {
    expect(moveMentions(text, "안녕 @수 반가워요", [sumin])).toEqual([]);
    expect(moveMentions(text, "안녕 수민 반가워요", [sumin])).toEqual([]);
    expect(moveMentions(text, "", [sumin])).toEqual([]);
  });

  it("같은 사람을 두 번 불렀을 때 하나를 지우면 남은 글자를 가리키는 하나만 남긴다", () => {
    const next = "@수민 ";
    const moved = moveMentions("@수민 @수민 ", next, [
      { memberId: 7, start: 0, end: 3 },
      { memberId: 7, start: 4, end: 7 },
    ]);
    expect(moved.map(({ start, end }) => next.slice(start, end))).toEqual(["@수민"]);
  });
});

describe("trimDraft", () => {
  it("앞 공백을 뗀 만큼 자리를 당긴다", () => {
    expect(trimDraft({ content: "  \n@수민 안녕 ", mentions: [{ memberId: 7, start: 3, end: 6 }] })).toEqual({
      content: "@수민 안녕",
      mentions: [{ memberId: 7, start: 0, end: 3 }],
    });
  });
});

describe("splitMentions", () => {
  it("언급만 나눠 강조하고 직접 친 @닉네임은 보통 글로 둔다", () => {
    expect(splitMentions("@수민 @수민", 0, [{ memberId: 7, start: 4, end: 7 }])).toEqual([
      { text: "@수민 ", isMention: false },
      { text: "@수민", isMention: true },
    ]);
  });

  it("링크 뒤 조각은 본문에서 시작하는 자리만큼 밀어 찾고, 조각 밖 언급은 무시한다", () => {
    expect(splitMentions(" @수민", 10, [{ memberId: 7, start: 11, end: 14 }, { memberId: 8, start: 0, end: 3 }]))
      .toEqual([
        { text: " ", isMention: false },
        { text: "@수민", isMention: true },
      ]);
  });

  it("언급이 없으면 한 조각이다", () => {
    expect(splitMentions("안녕", 0, [])).toEqual([{ text: "안녕", isMention: false }]);
  });
});
