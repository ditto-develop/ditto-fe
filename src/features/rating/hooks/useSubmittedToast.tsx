"use client";

import { useCallback } from "react";
import { useToast } from "@/context/ToastContext";
import { getSecretMatchingStatus } from "@/features/matching/api/secretMatchingApi";
import { hasSecretMatchingChance } from "@/features/matching/model/secretMatching";
import type { SecretMatchingStatus } from "@/features/matching/model/secretMatching";
import { RATING_ERROR_TOAST_ID } from "@/features/rating/hooks/useReviewSubmission";
import type { ChatEndType } from "@/features/rating/model/types";
import { SecretChanceToastMessage } from "@/features/rating/ui/SecretChanceToastMessage";
import { trackEvent } from "@/shared/lib/analytics";
import { describeError } from "@/shared/lib/api/apiError";
import { useFeatureFlag } from "@/shared/lib/hooks/useFeatureFlag";

/** 제출이 끝난 뒤 시크릿 상태를 더 기다리는 시간. 화면 이동은 기다리지 않고, 토스트만 이만큼 늦어질 수 있다. */
const SECRET_STATUS_WAIT_MS = 1000;

type SecretStatusLookup = Promise<SecretMatchingStatus | null>;

function withinWait(lookup: SecretStatusLookup): SecretStatusLookup {
  return Promise.race([
    lookup,
    new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), SECRET_STATUS_WAIT_MS);
    }),
  ]);
}

/**
 * 1:1 평가 제출 성공 토스트(1월 실험 A-2). 이번 주에 시크릿 매칭 기회가 남은 사람에게는 기본 문구 대신 그 안내를
 * 한 번 보여 준다. 대상이 아니거나 상태를 제때 못 읽으면 기본 문구다.
 *
 * 토스트는 화면 이동 뒤에도 남는다(toastScope.ts). 그래서 상태를 기다리는 동안 평가 화면이 사라져도 된다.
 */
export function useSubmittedToast(endType: ChatEndType | null) {
  const { showToast, removeToast } = useToast();
  const secretMatchingEnabled = useFeatureFlag("SECRET_MATCHING");

  /**
   * 제출 요청과 나란히 묻는다. 실패해도 평가 제출을 막지 않게 null 로 바꾼다.
   * `offer` 가 false 면 묻지 않고, 기본 문구가 바로 뜬다.
   */
  const lookUpSecretStatus = useCallback(
    async (offer: boolean): SecretStatusLookup => {
      if (!offer || !secretMatchingEnabled) return null;
      try {
        return await getSecretMatchingStatus();
      } catch (err: unknown) {
        console.error("[rating] 시크릿 매칭 상태 조회 실패, 기본 안내로:", describeError(err));
        return null;
      }
    },
    [secretMatchingEnabled],
  );

  const showSubmittedToast = useCallback(
    async (lookup: SecretStatusLookup) => {
      const status = await withinWait(lookup);
      removeToast(RATING_ERROR_TOAST_ID);

      if (!status || !hasSecretMatchingChance(status)) {
        showToast("평가를 제출했어요!", "success");
        return;
      }

      const params = { secret_state: status.state, end_type: endType ?? "UNKNOWN" };
      trackEvent("secret_toast_eligible", params);
      showToast(
        <SecretChanceToastMessage onShown={() => trackEvent("secret_toast_shown", params)} />,
        "success",
      );
    },
    [endType, removeToast, showToast],
  );

  return { lookUpSecretStatus, showSubmittedToast };
}
