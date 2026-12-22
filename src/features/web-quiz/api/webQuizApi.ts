import type { WebQuizCurrentResponse } from "@/features/web-quiz/model/types";
import { externalApiFetch } from "@/shared/lib/api/externalClient";

/** 지난주 1:1 문항과 선택 비율. 웹 답변은 서버로 보내지 않는다 — 이 조회가 웹 퀴즈의 유일한 API 호출이다. */
export function fetchCurrentWebQuiz(): Promise<WebQuizCurrentResponse> {
  return externalApiFetch<WebQuizCurrentResponse>("/api/v1/web-quiz/current");
}
