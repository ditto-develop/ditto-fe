export const QUESTION_COUNT = 12;
export const MINIMUM_MATCHES = 10;

export type QuizChoice = {
  id: string;
  text: string;
  ratio: number;
};

export type QuizQuestion = {
  id: string;
  text: string;
  choices: readonly QuizChoice[];
};

const percentFormat = new Intl.NumberFormat("ko-KR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const koreanWeekday = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  weekday: "short",
});

/** 문항별 선택 비율을 독립 확률로 보고 일치 개수의 분포를 계산한다. */
export function calculateMatchProbability(ratios: readonly number[]): number {
  if (
    ratios.length !== QUESTION_COUNT ||
    ratios.some((ratio) => !Number.isFinite(ratio) || ratio < 0 || ratio > 1)
  ) {
    throw new RangeError("웹 퀴즈에는 0~1 범위의 선택 비율 12개가 필요합니다.");
  }

  const distribution = Array<number>(QUESTION_COUNT + 1).fill(0);
  distribution[0] = 1;

  for (const ratio of ratios) {
    for (let matches = QUESTION_COUNT; matches > 0; matches--) {
      distribution[matches] =
        distribution[matches] * (1 - ratio) + distribution[matches - 1] * ratio;
    }
    distribution[0] *= 1 - ratio;
  }

  const probability = distribution.slice(MINIMUM_MATCHES).reduce((sum, value) => sum + value, 0);
  return Math.min(probability, 1);
}

export function formatQuizPercent(probability: number): string {
  return percentFormat.format(probability);
}

export function formatPeoplePerHundred(probability: number): string {
  const rounded = Math.round(probability * 100);
  if (probability > 0 && rounded === 0) return "100명 중 1명 미만이에요";
  return `100명 중 ${rounded}명꼴이에요`;
}

/** 기기 시간대와 상관없이 서울 기준 월~수(정규 퀴즈 기간)인지 본다. */
export function isRegularQuizDay(at: Date): boolean {
  const weekday = koreanWeekday.format(at);
  return weekday === "Mon" || weekday === "Tue" || weekday === "Wed";
}
