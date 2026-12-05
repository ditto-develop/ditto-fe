/**
 * BE 공통 에러 계약.
 *
 * BE는 두 방식으로 오류를 내려준다.
 * - 컨트롤러 내부 검증/비즈니스 오류: HTTP 200 + `success:false`
 * - JWT / API Key / 제재 게이트: 실제 HTTP 401·403
 *
 * 따라서 HTTP status만으로 성공을 판단하면 안 되고, 항상 body의 `success`와
 * `error.code`를 함께 봐야 한다. 두 경우 모두 이 ApiError로 정규화한다.
 */
export class ApiError extends Error {
  /** BE가 내려준 도메인 에러 코드(예: "6002"). 없으면 빈 문자열. */
  readonly code: string;
  /** error.statusCode 우선, 없으면 실제 HTTP status. */
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * 로그에 남길 수 있는 형태로 요약한다.
 *
 * `console.error("...", err)` 로 에러 객체를 그대로 넘기면 **앱 웹뷰 콘솔에서 `{}` 로 찍힌다**
 * — Error 의 name·message 가 열거 불가라 직렬화에서 사라지고, 네트워크 실패(TypeError)는
 * 애초에 담을 필드가 없다. 2026-09-07 기기 디버깅에서 실패 원인을 못 본 이유가 이것이다.
 * 사람이 읽을 문자열로 바꿔서 넘긴다.
 */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    return `ApiError code=${err.code || "-"} status=${err.status} message=${err.message}`;
  }
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err) ?? String(err);
  } catch {
    return String(err);
  }
}

export const API_ERROR_CODE = {
  /** 잘못된 요청값(필수값·파일 규칙·reason/source) */
  INVALID_REQUEST: "0001",
  /** 인증 필요. refresh 에서는 토큰 주인 회원이 없을 때 온다. */
  UNAUTHORIZED: "0002",
  /** 권한 없음(차단된 상대의 프로필 조회, 본인이 아닌 회원 탈퇴 등) */
  FORBIDDEN: "0003",
  /** 대상 없음 */
  NOT_FOUND: "0004",
  /** 서버에 없는 refresh 토큰(로그아웃했거나 새 토큰이 이미 쓰여 지워짐) */
  REFRESH_TOKEN_NOT_FOUND: "2001",
  /** 만료된 refresh 토큰 */
  REFRESH_TOKEN_EXPIRED: "2002",
  /** 자기 자신 신고 */
  REPORT_SELF: "6001",
  /** 동일 대상의 검토 대기 신고가 이미 존재 */
  REPORT_DUPLICATE: "6002",
  /** reason=etc인데 detail 누락 */
  REPORT_DETAIL_REQUIRED: "6003",
  /** 이미지 3장 초과. 번호는 신고 때 만들었지만 의견 스크린샷도 같이 쓴다(BE ATTACHMENT_IMAGE_LIMIT_EXCEEDED). */
  REPORT_TOO_MANY_IMAGES: "6004",
  /**
   * objectKey가 잘못되었거나 업로드 미완료. 의견 스크린샷도 같이 쓴다(BE INVALID_ATTACHMENT_IMAGE_KEY).
   * 발급받지 않은 키·다른 회원의 키·다른 용도(신고↔의견)의 키·이미 접수에 쓴 키도 여기다.
   */
  REPORT_INVALID_IMAGE_KEY: "6005",
  /** 이용 정지된 계정 */
  SANCTION_SUSPENDED: "6006",
  /** 영구 차단된 계정 */
  SANCTION_BANNED: "6007",
  /** 제재로 이번 주 퀴즈 참여 불가 */
  SANCTION_QUIZ_BLOCKED: "6008",
  /**
   * 이번 주에 다른 유형의 퀴즈를 이미 완주했다(BE `QUIZ_OTHER_TYPE_ALREADY_COMPLETED`, 답 제출 때만).
   * 시크릿 매칭에서는 그룹 완주자가 금 00:00 전이거나 성사된 그룹에 수락했으면 1:1 을 못 푼다. **그 답은 저장되지 않는다.**
   */
  QUIZ_OTHER_TYPE_ALREADY_COMPLETED: "4005",
  /**
   * 시크릿 매칭 늦은 응시 마감(BE #380 `QUIZ_SECRET_MATCHING_CLOSED`, ADR 0053).
   * 토 20:00 ~ 일요일에 1:1 셋 답을 내거나 문항을 조회하면 온다. **그 답은 저장되지 않는다.**
   */
  QUIZ_SECRET_MATCHING_CLOSED: "4007",
  /**
   * 탈퇴 거부. 남은 1:1 매칭 / 끝나지 않은 채팅방 / 재매칭 성사 후 방 미생성 셋 다
   * 같은 코드·메시지라 서버 응답만으로는 원인을 가릴 수 없다.
   */
  LEAVE_BLOCKED: "6011",
  /** 탈퇴한 회원의 토큰으로 보호 API 접근(토큰 갱신도 동일). 재가입 외 복구 경로는 없다. */
  MEMBER_LEFT: "6012",
  /**
   * 이미 수락한 그룹 초대. 5006은 이미 거절한 초대(자동 거절 포함)다.
   *
   * 다른 탭·기기에서 먼저 응답했을 때 온다. 에러를 띄우기보다 **후보 목록을 다시 받아
   * 화면을 맞추는 편이 자연스럽다**(BE 위키 Frontend-Group-Matching-Guide §에러 코드).
   */
  GROUP_ALREADY_ACCEPTED: "5005",
  /** 내가 이번 주 1:1 매칭이 이미 성사됨 — 다른 신청·수락은 서버가 막는다(BE #235). */
  ALREADY_MATCHED: "5003",
  /** 상대가 이번 주 다른 사람과 1:1 매칭이 성사됨(BE #235). 다시 시도해도 결과는 같다. */
  COUNTERPART_ALREADY_MATCHED: "5010",
  /** 이미 거절한 그룹 초대. 한 그룹을 수락하면 같은 주의 나머지가 자동 거절되므로 흔하다. */
  GROUP_ALREADY_DECLINED: "5006",
  /**
   * 응답 대상이 이번 운영 주의 퀴즈셋이 아님(BE PR #176 / ADR 0026).
   *
   * 서버가 수락·거절·매칭 요청 경로에서 주차를 검사한다. 화면에 지난 주 카드가 남아 있었거나
   * (탭을 열어 둔 채 자정을 넘김) 다른 기기에서 먼저 응답한 뒤 들어온 경우라 **에러로 띄우기보다
   * 후보 목록을 다시 받아 화면을 맞추는 쪽이 맞다** — 다시 받으면 지난 주 카드는 사라진다.
   */
  MATCH_NOT_CURRENT_WEEK: "5008",
  /** 평가 대상이 아님 / 그룹인데 재매칭 쌍이 없음(후자는 서버 정합 문제) */
  REVIEW_INVALID_TARGET: "8001",
  /** 별점 범위·코멘트 길이·재매칭 의사 누락/금지 위반 — message를 그대로 노출해도 된다 */
  REVIEW_INVALID_VALUE: "8002",
  /** 없는 평가 / 남의 평가(존재 여부를 숨기려 403이 아닌 404) */
  REVIEW_NOT_FOUND: "8004",
  /** 이미 확정한 답변을 다른 내용으로 재제출 */
  REVIEW_ALREADY_ANSWERED: "8005",
  /**
   * 내 것이 아닌 디바이스 토큰 해제 시도.
   *
   * 공용 기기에서 계정을 바꾸면 토큰 소유자가 새 회원으로 넘어간다. 그 뒤 이전 계정의
   * 로그아웃 처리가 같은 토큰을 해제하려 하면 이 코드가 온다 — **정상 경로이며
   * 실패로 노출하면 안 된다**(BE 위키 Frontend-Push-Guide §2).
   */
  DEVICE_NOT_OWNED: "8301",
  /**
   * 세션(accessToken)은 유효하지만 회원가입이 완료되지 않은 계정.
   * 로그인 응답의 signupRequired와 별개로, 홈 데이터 등 보호 API 쪽에서 이 코드로 막힌 계정이
   * 실제로 존재한다(2026-09-08 실기기 로그로 확인) — signupRequired:false로 로그인시켜 놓고
   * 이후 모든 보호 API가 이 코드로 거부해 홈이 카드 없이 빈 화면으로 보였다.
   */
  SIGNUP_INCOMPLETE: "3001",
  /**
   * 이미 쓰이는 닉네임. 남이 v2 확인으로 10분 예약해 둔 닉네임에도, 동시 가입 충돌에도 온다
   * (BE 위키 Frontend-QA-Fixes-Guide §1).
   */
  NICKNAME_ALREADY_EXISTS: "3003",
  /** 닉네임 변경 2회 소진 — 14일 잠금 중. 해제 시각은 GET /users/me 의 nicknameChangeLockedUntil. */
  NICKNAME_CHANGE_LOCKED: "3004",
  /** 끝나지 않은 채팅방(예약·진행 중)이 있어 닉네임을 바꿀 수 없음. */
  NICKNAME_CHANGE_IN_ACTIVE_CHAT: "3005",
} as const;

/** 세션 전체를 막는 제재 코드(전역 인터셉트 대상). 6008은 퀴즈 인라인이라 제외한다. */
export const BLOCKING_SANCTION_CODES: readonly string[] = [
  API_ERROR_CODE.SANCTION_SUSPENDED,
  API_ERROR_CODE.SANCTION_BANNED,
];

/**
 * 제재(6006/6007)는 특정 화면이 아니라 세션 전체에 걸린다.
 * api 레이어가 feature/라우터를 직접 알지 않도록 이벤트만 쏘고,
 * SanctionGate가 받아 제재 안내 화면으로 보낸다.
 * externalClient와 generated client 양쪽에서 모두 사용한다.
 */
export const SANCTION_EVENT = "ditto:sanctioned";

export function notifySanctionedIfBlocked(code: string): void {
  if (typeof window === "undefined") return;
  if (!BLOCKING_SANCTION_CODES.includes(code)) return;
  window.dispatchEvent(new CustomEvent(SANCTION_EVENT, { detail: { code } }));
}

/**
 * SIGNUP_INCOMPLETE(3001)도 제재와 같은 성격이다 — 특정 화면이 아니라 세션 전체에 걸린다.
 * api 레이어가 feature/라우터를 직접 알지 않도록 이벤트만 쏘고, SignupIncompleteGate가 받아
 * 회원가입 화면으로 보낸다.
 */
export const SIGNUP_INCOMPLETE_EVENT = "ditto:signup-incomplete";

export function notifySignupIncompleteIfBlocked(code: string): void {
  if (typeof window === "undefined") return;
  if (code !== API_ERROR_CODE.SIGNUP_INCOMPLETE) return;
  window.dispatchEvent(new CustomEvent(SIGNUP_INCOMPLETE_EVENT));
}

/**
 * 탈퇴한 회원의 토큰(6012). 다른 기기에서 탈퇴했으면 이 기기의 access 토큰이 만료될 때까지
 * 모든 보호 API 가 이 코드로 막힌다. MemberLeftGate 가 받아 세션을 지우고 첫 화면으로 보낸다.
 */
export const MEMBER_LEFT_EVENT = "ditto:member-left";

export function notifyMemberLeftIfBlocked(code: string): void {
  if (typeof window === "undefined") return;
  if (code !== API_ERROR_CODE.MEMBER_LEFT) return;
  window.dispatchEvent(new CustomEvent(MEMBER_LEFT_EVENT));
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getApiErrorCode(error: unknown): string {
  return isApiError(error) ? error.code : "";
}

export function hasApiErrorCode(error: unknown, ...codes: string[]): boolean {
  return codes.includes(getApiErrorCode(error));
}
