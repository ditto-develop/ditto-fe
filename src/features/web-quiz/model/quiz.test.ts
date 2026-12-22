import { describe, expect, it } from "vitest";

import {
  calculateMatchProbability,
  formatPeoplePerHundred,
  formatQuizPercent,
  isRegularQuizDay,
} from "@/features/web-quiz/model/quiz";

describe("calculateMatchProbability", () => {
  it.each([
    [0.5, 0.019287109375, "1.9%"],
    [0.55, 0.04214198259757205, "4.2%"],
    [0.7, 0.25281534785499993, "25.3%"],
  ])("문항당 %s인 기획 검증값과 일치한다", (ratio, expected, displayed) => {
    const result = calculateMatchProbability(Array<number>(12).fill(ratio));
    expect(result).toBeCloseTo(expected, 12);
    expect(formatQuizPercent(result)).toBe(displayed);
  });

  it("9, 10, 12개 확정 일치의 경계를 포함한다", () => {
    expect(calculateMatchProbability([...Array<number>(9).fill(1), 0, 0, 0])).toBe(0);
    expect(calculateMatchProbability([...Array<number>(10).fill(1), 0, 0])).toBe(1);
    expect(calculateMatchProbability(Array<number>(12).fill(1))).toBe(1);
  });

  it("문항마다 다른 확률을 사용한다", () => {
    expect(calculateMatchProbability([...Array<number>(9).fill(1), 0.2, 0.8, 0])).toBeCloseTo(0.84);
  });

  it("문항 수나 비율이 잘못된 응답을 확률로 표시하지 않는다", () => {
    expect(() => calculateMatchProbability(Array<number>(11).fill(0.5))).toThrow(RangeError);
    for (const value of [-0.1, 1.1, NaN, Infinity]) {
      expect(() => calculateMatchProbability([...Array<number>(11).fill(0.5), value])).toThrow(RangeError);
    }
  });
});

describe("formatPeoplePerHundred", () => {
  it("양수와 정확한 0을 구분하고 표시 확률과 별개로 원본 확률을 반올림한다", () => {
    expect(formatPeoplePerHundred(0)).toBe("100명 중 0명꼴이에요");
    expect(formatPeoplePerHundred(0.0049)).toBe("100명 중 1명 미만이에요");
    expect(formatPeoplePerHundred(0.087)).toBe("100명 중 9명꼴이에요");
  });
});

describe("isRegularQuizDay", () => {
  it.each([
    ["2026-12-20T14:59:59Z", false],
    ["2026-12-20T15:00:00Z", true],
    ["2026-12-23T14:59:59Z", true],
    ["2026-12-23T15:00:00Z", false],
  ])("%s의 서울 기준 요일을 사용한다", (instant, result) => {
    expect(isRegularQuizDay(new Date(instant))).toBe(result);
  });
});
