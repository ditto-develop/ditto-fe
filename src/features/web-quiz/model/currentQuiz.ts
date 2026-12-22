import { QUESTION_COUNT } from "@/features/web-quiz/model/quiz";
import type { QuizQuestion } from "@/features/web-quiz/model/quiz";
import type { WebQuizSetDto } from "@/features/web-quiz/model/types";

/**
 * 서버 셋을 화면용 문항으로 바꾼다. 12문항이 아니거나 비율이 0~1 밖이면 null(미게시로 본다).
 * 서버는 문항 수를 검사하지 않지만 결과 문구가 "12개 중 10개 이상"이라 다른 수로는 계산할 수 없다.
 */
export function toQuizQuestions(quizSet: WebQuizSetDto): QuizQuestion[] | null {
  if (quizSet.quizzes.length !== QUESTION_COUNT) return null;

  const questions = quizSet.quizzes.map((quiz) => ({
    id: String(quiz.id),
    text: quiz.question,
    choices: quiz.choices.map((choice) => ({ id: String(choice.id), text: choice.content, ratio: choice.ratio })),
  }));

  const isValid = questions.every(
    (question) =>
      question.choices.length > 0 &&
      question.choices.every((choice) => Number.isFinite(choice.ratio) && choice.ratio >= 0 && choice.ratio <= 1),
  );
  return isValid ? questions : null;
}

/**
 * 서버 시각은 오프셋 없는 KST 문자열이다. 기기 시계와의 차이(ms)를 돌려준다. 읽을 수 없으면 0(기기 시계를 쓴다).
 * Safari 는 소수 초가 세 자리를 넘으면 읽지 못해서 밀리초까지만 남긴다.
 */
export function serverClockOffsetMs(serverTime: string, receivedAt: number): number {
  const trimmed = serverTime.replace(/(\.\d{3})\d+/, "$1");
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const parsed = Date.parse(hasZone ? trimmed : `${trimmed}+09:00`);
  return Number.isNaN(parsed) ? 0 : parsed - receivedAt;
}
