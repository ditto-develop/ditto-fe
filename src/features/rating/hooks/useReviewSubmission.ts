"use client";

import { useCallback, useState } from "react";
import { useToast } from "@/context/ToastContext";
import { containsForbiddenWord } from "@/features/chat";
import { submitMemberReview } from "@/features/rating/api/reviewApi";
import { toReviewError } from "@/features/rating/lib/reviewError";
import { FORBIDDEN_COMMENT_MESSAGE } from "@/features/rating/model/labels";
import {
  isRematchAnnounced,
  markRematchAnnounced,
  rememberSubmittedReview,
} from "@/features/rating/lib/reviewStorage";
import type {
  MemberReview,
  RematchInfo,
  ReviewSubmitResult,
  SubmitReviewBody,
} from "@/features/rating/model/types";

/**
 * 평가 화면이 띄우는 오류 토스트의 id. 토스트는 하나가 떠 있으면 다음 것을 무시하므로,
 * 실패 직후 다시 눌러 성공하면 이 토스트를 먼저 걷어야 성공 안내가 보인다.
 */
export const RATING_ERROR_TOAST_ID = "rating-error";

interface UseReviewSubmissionResult {
  submitting: boolean;
  /** 아직 알리지 않은 성사. 축하 화면을 닫으면 clearRematch로 비운다. */
  rematch: RematchInfo | null;
  clearRematch: () => void;
  submitTarget: (memberId: number, body: SubmitReviewBody) => Promise<ReviewSubmitResult | null>;
}

/**
 * 대상 한 명 제출. 실패는 여기서 토스트로 처리하고 null을 돌려준다.
 * 8005/8004는 화면과 서버 상태가 어긋난 것이므로 목록을 다시 읽어 확정 상태로 되돌린다.
 */
export function useReviewSubmission(
  review: MemberReview,
  reload: () => Promise<void>,
): UseReviewSubmissionResult {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [rematch, setRematch] = useState<RematchInfo | null>(null);

  const submitTarget = useCallback(
    async (memberId: number, body: SubmitReviewBody) => {
      if (submitting) return null;
      // 비속어가 든 코멘트는 보내지 않는다. 입력란 아래 안내가 이미 떠 있다.
      if (containsForbiddenWord(body.comment ?? "")) {
        showToast(FORBIDDEN_COMMENT_MESSAGE, "error", { id: RATING_ERROR_TOAST_ID });
        return null;
      }

      setSubmitting(true);
      try {
        // 성사 회수용 재전송에 쓸 수 있도록 보낸 값을 그대로 남긴다.
        rememberSubmittedReview(review.reviewId, memberId, body);
        const result = await submitMemberReview(review.reviewId, memberId, body);

        // rematch는 재전송에도 다시 실려 오므로 이미 알린 성사는 건너뛴다.
        if (result.rematch && !isRematchAnnounced(result.rematch.matchedMemberId, result.rematch.matchedAt)) {
          markRematchAnnounced(result.rematch.matchedMemberId, result.rematch.matchedAt);
          setRematch(result.rematch);
        }

        return result;
      } catch (err: unknown) {
        const { kind, message } = toReviewError(err);
        showToast(message, "error", { id: RATING_ERROR_TOAST_ID });
        if (kind === "already-answered" || kind === "not-found") await reload();
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [review.reviewId, reload, showToast, submitting],
  );

  const clearRematch = useCallback(() => setRematch(null), []);

  return { submitting, rematch, clearRematch, submitTarget };
}
