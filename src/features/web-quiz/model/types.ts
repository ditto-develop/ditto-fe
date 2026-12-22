/**
 * GET /api/v1/web-quiz/current (ditto-server ADR 0065). 로그인 없이 `X-API-Key` 만으로 부른다.
 * 지난 운영 주의 1:1 퀴즈 문항과 목요일 마감 스냅샷의 선택 비율만 담긴다. 참여 인원은 없다.
 */
export type WebQuizCurrentResponse = {
  /** 서버 시각(KST, 오프셋 없는 LocalDateTime). 어드민 시각 오버라이드가 반영된다. */
  serverTime: string;
  /** 공개할 셋이 없으면(첫 회차 전·휴회·마감 완주자 0명) null */
  quizSet: WebQuizSetDto | null;
};

export type WebQuizSetDto = {
  weekStartedOn: string;
  /** 표시 순서. 서버는 문항 수를 검사하지 않는다. */
  quizzes: WebQuizQuestionDto[];
};

export type WebQuizQuestionDto = {
  id: number;
  question: string;
  /** 표시 순서 */
  choices: WebQuizChoiceDto[];
};

export type WebQuizChoiceDto = {
  id: number;
  content: string;
  /** 0~1, 소수 넷째 자리 반올림. 문항 안 합을 1로 맞추지 않는다. */
  ratio: number;
};
