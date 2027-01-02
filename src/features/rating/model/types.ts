/**
 * 평가(member-review) 계약. GET /api/v1/member-reviews, PUT .../targets/{memberId}.
 *
 * 채팅이 끝나면 서버가 평가를 열고, 그룹 평가에 실린 재매칭 의사가 양쪽에서 맞으면
 * 1:1 채팅방이 열린다(월~수 성사면 바로, 목~일 성사면 다음 월요일. 수요일까지 열린다). 재매칭 전용 조회 API는 아직 없어서,
 * 성사 여부는 제출 응답의 rematch로만 관측한다.
 */

/**
 * 1번 문항(많이 친해졌나요?)의 답. 이름은 오프라인 만남 문항 시절 서버 enum 그대로다.
 * APPOINTMENT_MADE·NO_SHOW는 더 고르지 않지만 옛 응답에 남아 있다(#52).
 */
export type MeetingStatus =
  | "MET"
  | "CONTACT_EXCHANGED"
  | "CHAT_ONLY"
  | "NO_REPLY"
  | "APPOINTMENT_MADE"
  | "NO_SHOW";

/**
 * 1:1 방을 직접 나간 사람의 1번 문항 답(1월 실험 B). `MeetingStatus` 를 대체한다.
 * 이름이 겹치는 CONTACT_EXCHANGED·NO_REPLY 도 다른 질문의 답이라 서로 옮기지 않는다.
 */
export type ExitReason = "NO_REPLY" | "NOT_COMPATIBLE" | "NO_TOPIC" | "CONTACT_EXCHANGED" | "OTHER";

/**
 * 1:1 방이 어떻게 끝났는지. **평가하는 사람 기준**으로 서버가 정한다 — 같은 방이라도 나간 사람은
 * SELF_LEFT, 남은 사람은 PARTNER_LEFT 다. 서버가 누가 나갔는지 확인하지 못하면 UNKNOWN 이다.
 */
export type ChatEndType = "EXPIRED" | "SELF_LEFT" | "PARTNER_LEFT" | "UNKNOWN";

/** 평가가 열리는 방은 PERSONAL·GROUP 둘뿐이다. REMATCH 방은 평가를 열지 않는다. */
export type ReviewMatchType = "PERSONAL" | "GROUP";

/** COMPLETED는 목록에서 사라지므로 실질적으로 제출 응답에서만 관측된다. */
export type ReviewStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export type ReviewTargetGender = "MALE" | "FEMALE";

/** 상대가 완전 삭제되면 nickname~profileImageUrl 5개가 null로 내려온다. */
export interface ReviewTarget {
  memberId: number;
  nickname: string | null;
  gender: ReviewTargetGender | null;
  age: number | null;
  /** 지역 code(seoul 등). 표시 문구는 FE가 매핑한다. */
  location: string | null;
  /** 캐리커쳐 식별자(m1 등). */
  profileImageUrl: string | null;
  /** 내가 확정한 값. 미제출이면 null. */
  meetingStatus: MeetingStatus | null;
  rating: number | null;
  comment: string | null;
  /** null이면 아직 제출하지 않은 대상 — 완료 판정은 반드시 이 필드로 한다. */
  answeredAt: string | null;
}

export interface MemberReview {
  reviewId: number;
  matchType: ReviewMatchType;
  matchId: number;
  chatRoomId: number;
  /** 채팅이 끝난 시각(yyyy-MM-dd HH:mm:ss, KST). 정렬 키이며 마감 시한이 아니다. */
  availableAt: string;
  status: ReviewStatus;
  answeredTargetCount: number;
  totalTargetCount: number;
  /** 순서는 채팅 종료 시점에 동결된다. 별도 정렬이 필요 없다. */
  targets: ReviewTarget[];
  /**
   * 문항 버전. 서버가 아직 내려주지 않거나 실험 전에 끝난 방이면 null 이고, 기존 문항을 그린다.
   * 어떤 버전이 무엇을 묻는지는 `reviewQuestions.ts` 가 정한다.
   */
  questionVersion: number | null;
  /** 종료 유형. questionVersion 과 함께 내려온다. */
  endType: ChatEndType | null;
}

export interface SubmitReviewBody {
  /** 답한 문항 버전. 기존 문항으로 낸 답에는 싣지 않아 서버가 실험 응답과 섞지 않는다. */
  questionVersion?: number;
  /** 직접 종료(SELF_LEFT) 평가만 빼고 필수. */
  meetingStatus?: MeetingStatus;
  /** 직접 종료(SELF_LEFT) 평가에서만 필수. */
  exitReason?: ExitReason;
  /** 시간 만료(EXPIRED)이고 CHAT_ONLY 일 때만 필수. false 도 답이다. */
  wantsToContinue?: boolean;
  /** 1~5 정수. */
  rating: number;
  /** trim 후 최대 50자. 비어 있으면 null. */
  comment: string | null;
  /** 그룹이면 필수 / 1:1이면 보내면 안 된다(둘 다 위반 시 8002). */
  wantsOneToOneRematch?: boolean;
}

export interface RematchInfo {
  matchedMemberId: number;
  matchedAt: string;
}

export interface ReviewSubmitResult {
  reviewId: number;
  status: ReviewStatus;
  answeredTargetCount: number;
  totalTargetCount: number;
  /** COMPLETED가 아니면 null. */
  completedAt: string | null;
  /**
   * 이 쌍이 성사돼 있으면 실린다. 재전송에도 다시 오므로 축하 화면 중복 노출은
   * FE가 막아야 한다(markRematchAnnounced).
   */
  rematch: RematchInfo | null;
}

/** 화면 입력 상태. 제출 직전에 SubmitReviewBody로 변환한다. */
export interface ReviewFormValue {
  meetingStatus: MeetingStatus | null;
  rating: number;
  comment: string;
}

/** 1:1 평가 입력 상태. 어떤 칸을 쓰는지는 `ReviewQuestions` 가 정한다. */
export interface OneOnOneReviewFormValue extends ReviewFormValue {
  exitReason: ExitReason | null;
  /** 아직 고르지 않았으면 null. "아니요"는 false 라 truthy 로 판정하면 안 된다. */
  wantsToContinue: boolean | null;
}

/** 그룹 평가 입력 상태 — 대상마다 재매칭 의사를 함께 확정한다. */
export interface GroupReviewFormValue extends ReviewFormValue {
  wantsOneToOneRematch: boolean;
}
