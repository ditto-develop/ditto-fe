/** 서버 `ErrorCode` 의 퀴즈 결과 댓글 코드(84xx). */
export const QUIZ_COMMENT_ERROR_CODE = {
  NOT_OPEN: "8401",
  NOT_PARTICIPANT: "8402",
  NOT_FOUND: "8403",
  NOT_SHOWN: "8404",
  TOO_FREQUENT: "8405",
  NOT_REPLYABLE: "8406",
  UNAVAILABLE: "8407",
  ALREADY_REPORTED: "8408",
} as const;
