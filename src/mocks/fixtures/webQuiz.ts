import type { WebQuizCurrentResponse } from "@/features/web-quiz/model/types";

// 목 모드에서 흐름을 확인하는 연습용 질문이다. 실제 회차의 질문과 비율은 쓰지 않는다.
const practiceQuestions = [
  ["쉬는 날 아침에 하고 싶은 일은?", "늦잠 자기", "산책 나가기"],
  ["빵집에서 하나를 고른다면?", "소금빵", "크루아상"],
  ["여행에 챙겨 갈 것은?", "책 한 권", "작은 카메라"],
  ["주말에 더 가 보고 싶은 곳은?", "도서관", "재래시장"],
  ["비가 오면 듣고 싶은 소리는?", "창문에 떨어지는 빗소리", "우산을 두드리는 빗소리"],
  ["나를 닮은 계절을 고른다면?", "봄", "가을"],
  ["책상 옆에 하나를 놓는다면?", "작은 화분", "사진 액자"],
  ["하루를 색으로 기록한다면?", "파란색", "연두색"],
  ["친구와 만나면 먼저 하고 싶은 것은?", "커피 마시기", "동네 걷기"],
  ["빈 벽을 채운다면?", "그림 한 점", "여행 지도"],
  ["오래 간직하고 싶은 것은?", "손편지", "함께 찍은 사진"],
  ["낯선 곳에 도착하면 가장 먼저 할 것은?", "지도를 펼친다", "눈에 띄는 길로 걷는다"],
] as const;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** GET /api/v1/web-quiz/current 목 응답. 서버처럼 지금 시각을 오프셋 없는 KST 로 싣는다. */
export function webQuizCurrent(): WebQuizCurrentResponse {
  return {
    serverTime: new Date(Date.now() + KST_OFFSET_MS).toISOString().slice(0, 19),
    quizSet: {
      weekStartedOn: "2026-12-14",
      quizzes: practiceQuestions.map(([question, firstChoice, secondChoice], index) => ({
        id: 901 + index,
        question,
        choices: [
          { id: 9001 + index * 2, content: firstChoice, ratio: index === 0 ? 0.6 : 0.5 },
          { id: 9002 + index * 2, content: secondChoice, ratio: index === 0 ? 0.4 : 0.5 },
        ],
      })),
    },
  };
}
