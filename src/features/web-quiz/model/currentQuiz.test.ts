import { describe, expect, it } from "vitest";

import { serverClockOffsetMs, toQuizQuestions } from "@/features/web-quiz/model/currentQuiz";
import type { WebQuizSetDto } from "@/features/web-quiz/model/types";

function quizSet(count: number, ratio = 0.5): WebQuizSetDto {
  return {
    weekStartedOn: "2026-12-14",
    quizzes: Array.from({ length: count }, (_, index) => ({
      id: 100 + index,
      question: `질문 ${index + 1}`,
      choices: [
        { id: 1000 + index * 2, content: "A", ratio },
        { id: 1001 + index * 2, content: "B", ratio: 1 - ratio },
      ],
    })),
  };
}

describe("toQuizQuestions", () => {
  it("서버 순서를 지키고 id 를 문자열로 바꾼다", () => {
    const questions = toQuizQuestions(quizSet(12, 0.6));
    expect(questions).toHaveLength(12);
    expect(questions?.[0]).toEqual({
      id: "100",
      text: "질문 1",
      choices: [
        { id: "1000", text: "A", ratio: 0.6 },
        { id: "1001", text: "B", ratio: 0.4 },
      ],
    });
  });

  it("12문항이 아니면 미게시로 본다", () => {
    expect(toQuizQuestions(quizSet(11))).toBeNull();
    expect(toQuizQuestions(quizSet(13))).toBeNull();
  });

  it("비율이 0~1 밖이거나 선택지가 없으면 미게시로 본다", () => {
    const broken = quizSet(12);
    broken.quizzes[3].choices[0].ratio = 1.2;
    expect(toQuizQuestions(broken)).toBeNull();

    const empty = quizSet(12);
    empty.quizzes[5].choices = [];
    expect(toQuizQuestions(empty)).toBeNull();
  });

  it("비율 0과 1은 그대로 받는다", () => {
    expect(toQuizQuestions(quizSet(12, 0))).not.toBeNull();
    expect(toQuizQuestions(quizSet(12, 1))).not.toBeNull();
  });
});

describe("serverClockOffsetMs", () => {
  const receivedAt = Date.UTC(2026, 11, 21, 15, 0, 0);

  it("오프셋 없는 서버 시각을 KST 로 읽는다", () => {
    expect(serverClockOffsetMs("2026-12-22T00:00:00", receivedAt)).toBe(0);
    expect(serverClockOffsetMs("2026-12-22T00:00:05", receivedAt)).toBe(5000);
  });

  it("마이크로·나노초는 밀리초까지만 읽는다", () => {
    expect(serverClockOffsetMs("2026-12-22T00:00:00.123456789", receivedAt)).toBe(123);
  });

  it("오프셋이 붙어 오면 그대로 쓰고, 읽을 수 없으면 기기 시계를 쓴다", () => {
    expect(serverClockOffsetMs("2026-12-21T15:00:01Z", receivedAt)).toBe(1000);
    expect(serverClockOffsetMs("not-a-time", receivedAt)).toBe(0);
  });
});
