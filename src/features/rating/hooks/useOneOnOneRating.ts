"use client";

import { useMemo, useState } from "react";
import { useReviewSubmission } from "@/features/rating/hooks/useReviewSubmission";
import {
  INITIAL_ONE_ON_ONE_FORM,
  toOneOnOneMissingMessage,
  toOneOnOneReviewBody,
  toReviewQuestions,
} from "@/features/rating/model/reviewQuestions";
import type {
  MemberReview,
  OneOnOneReviewFormValue,
  ReviewSubmitResult,
} from "@/features/rating/model/types";

/** 1:1 평가는 대상이 1명이고 wantsOneToOneRematch를 보내면 8002다. 묻는 문항은 `toReviewQuestions` 가 정한다. */
export function useOneOnOneRating(review: MemberReview, reload: () => Promise<void>) {
  const [form, setForm] = useState<OneOnOneReviewFormValue>(INITIAL_ONE_ON_ONE_FORM);
  const { submitting, rematch, clearRematch, submitTarget } = useReviewSubmission(review, reload);

  const target = review.targets[0] ?? null;
  const questions = useMemo(() => toReviewQuestions(review), [review]);
  const missingRequiredMessage = toOneOnOneMissingMessage(questions, form);
  const canSubmit = missingRequiredMessage === null && !submitting && target !== null;

  const submit = async (): Promise<ReviewSubmitResult | null> => {
    const body = toOneOnOneReviewBody(questions, form);
    if (!canSubmit || !target || !body) return null;
    return submitTarget(target.memberId, body);
  };

  return {
    target,
    questions,
    form,
    setForm,
    submitting,
    canSubmit,
    missingRequiredMessage,
    rematch,
    clearRematch,
    submit,
  };
}
