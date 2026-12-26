import type { ImageAttachment } from "@/shared/hooks/useImageAttachments";
import type {
  PresignedUpload,
  PresignedUploadFileRequest,
  PresignedUploadsResponse,
} from "@/shared/lib/api/presignedUpload";

/** BE 계약의 reason code (PR #97). */
export type ReportReason =
  | "inappropriate-behavior"
  | "money-demand"
  | "false-information"
  | "underage"
  | "etc";

/** 신고 진입 화면. 프로필(그룹 멤버 프로필 포함)은 profile, 1:1 채팅 메뉴는 chat-room, 퀴즈 결과 댓글은 quiz-comment. */
export type ReportSource = "profile" | "match-result" | "chat-room" | "quiz-comment";

export type ReportReasonOption = {
  value: ReportReason;
  emoji: string;
  label: string;
  description: string;
  /** true면 detail 입력이 필수다(BE code 6003). */
  detailRequired?: boolean;
};

/** 증거 첨부 슬롯. */
export type ReportEvidence = ImageAttachment;

/** POST /api/v1/user-reports/image-upload-urls — 파일당 최대 5 MiB. */
export type ImageUploadFileRequest = PresignedUploadFileRequest;

export type ImageUploadUrl = PresignedUpload;

export type ImageUploadUrlsResponse = PresignedUploadsResponse;

/** POST /api/v1/user-reports */
export type CreateUserReportRequest = {
  reportedMemberId: number;
  /** 1개 이상, 중복 없이(BE 위키 Frontend-QA-Fixes-Guide §4). 있으면 서버는 reason 을 무시한다. */
  reasons: ReportReason[];
  /**
   * 단일 사유(구 계약). reasons 를 모르는 서버에 대비해 첫 사유를 함께 싣는다 — BE 가 당분간
   * 계속 받는다고 명시했다. 서버 배포가 끝나면 뺀다.
   */
  reason: ReportReason;
  source: ReportSource;
  detail?: string;
  imageKeys: string[];
  /** BE 필수 필드. 신고는 항상 차단을 동반하므로 FE는 true로 보낸다(2026-09-27 정책). */
  block: boolean;
  /** source 가 quiz-comment 일 때만 보낸다. 다른 신고에 실으면 서버가 거부한다. */
  quizCommentId?: number;
};

export type CreateUserReportResponse = {
  id: number;
};

/** 신고 완료 화면에 필요한 값. */
export type ReportResult = {
  reportId: number;
  targetNickname: string;
};

export type ReportTarget = {
  userId: number;
  nickname: string;
  profileImageUrl: string | null;
};
