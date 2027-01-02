import { externalApiFetch } from "@/shared/lib/api/externalClient";
import type {
  ChatEndType,
  MeetingStatus,
  MemberReview,
  ReviewSubmitResult,
  ReviewTarget,
  SubmitReviewBody,
} from "@/features/rating/model/types";
import { toAvatarImageUrl } from "@/shared/lib/avatar";

const COMMENT_MAX_LENGTH = 50;
const KNOWN_END_TYPES: ReadonlySet<string> = new Set<ChatEndType>([
  "EXPIRED",
  "SELF_LEFT",
  "PARTNER_LEFT",
  "UNKNOWN",
]);

/**
 * 아직 완료하지 않은 평가 전건. 페이징이 없고 availableAt 오름차순으로 내려온다.
 * 마지막 대상을 제출해 COMPLETED가 되면 목록에서 사라지고, 완료된 평가를 다시
 * 조회할 API는 없다.
 */
export async function getMemberReviews(): Promise<MemberReview[]> {
  const reviews = await externalApiFetch<MemberReview[]>("/api/v1/member-reviews");
  return (reviews ?? []).map(normalizeReview);
}

/**
 * 대상 한 명 제출. 최종이며 수정도 임시저장도 없다.
 * 같은 내용 재전송은 멱등이고, 성사된 쌍이면 rematch가 다시 실려 온다.
 */
export function submitMemberReview(
  reviewId: number,
  memberId: number,
  body: SubmitReviewBody,
): Promise<ReviewSubmitResult> {
  return externalApiFetch<ReviewSubmitResult>(
    `/api/v1/member-reviews/${reviewId}/targets/${memberId}`,
    { method: "PUT", body },
  );
}

/** 서버가 trim 후 비교/저장하므로 여기서 미리 trim해 재전송 멱등성을 맞춘다. 비어 있으면 null. */
export function toSubmitComment(comment: string): string | null {
  const trimmed = comment.trim();
  return trimmed.length > 0 ? trimmed.slice(0, COMMENT_MAX_LENGTH) : null;
}

/**
 * 화면 입력값 → 요청 바디. 1번 문항이 만남 상태인 평가(그룹, 기존 1:1)가 쓴다.
 * wantsOneToOneRematch는 그룹에만 싣는다 — 1:1에 실으면 8002다.
 */
export function toSubmitReviewBody(
  form: { meetingStatus: MeetingStatus; rating: number; comment: string },
  wantsOneToOneRematch?: boolean,
): SubmitReviewBody {
  return {
    meetingStatus: form.meetingStatus,
    rating: form.rating,
    comment: toSubmitComment(form.comment),
    ...(wantsOneToOneRematch === undefined ? {} : { wantsOneToOneRematch }),
  };
}

/** targets가 swagger required에 빠져 있어 방어한다(실제 응답에는 항상 실린다). */
function normalizeReview(review: MemberReview): MemberReview {
  const targets = (review.targets ?? []).map(normalizeTarget);
  return {
    ...review,
    targets,
    answeredTargetCount: review.answeredTargetCount ?? targets.filter(isAnswered).length,
    totalTargetCount: review.totalTargetCount ?? targets.length,
    questionVersion: review.questionVersion ?? null,
    endType: toEndType(review.endType),
  };
}

/** 서버가 값을 늘려도 화면은 깨지지 않는다 — 모르는 유형은 UNKNOWN 으로 보고 만남 상태를 묻는다. */
function toEndType(endType: string | null | undefined): ChatEndType | null {
  if (!endType) return null;
  return KNOWN_END_TYPES.has(endType) ? (endType as ChatEndType) : "UNKNOWN";
}

function normalizeTarget(target: ReviewTarget): ReviewTarget {
  return {
    ...target,
    nickname: target.nickname ?? null,
    gender: target.gender ?? null,
    age: target.age ?? null,
    location: target.location ?? null,
    profileImageUrl: toAvatarImageUrl(target.profileImageUrl ?? null),
    meetingStatus: target.meetingStatus ?? null,
    rating: target.rating ?? null,
    comment: target.comment ?? null,
    answeredAt: target.answeredAt ?? null,
  };
}

/** 완료 판정은 answeredAt으로만 한다(가이드 명시). */
export function isAnswered(target: ReviewTarget): boolean {
  return target.answeredAt !== null;
}
