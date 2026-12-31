"use client";

import { QuizRecordDetailContainer } from "@/features/records/containers/QuizRecordDetailContainer";
import { useStaticRouteParam } from "@/shared/lib/staticRouteParam";

function RecordDetailContent() {
  const quizSetId = Number(useStaticRouteParam("records", "quizSetId"));
  return <QuizRecordDetailContainer key={quizSetId} quizSetId={quizSetId} />;
}

/** 8.1 내 답변 보기 / 퀴즈 결과. */
export function RecordDetailPageClient() {
  return <RecordDetailContent />;
}
