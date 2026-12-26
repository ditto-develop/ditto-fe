"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { QuizCommentsContainer } from "@/features/quiz-comment/containers/QuizCommentsContainer";
import { toQuizCommentEntry } from "@/features/quiz-comment/lib/quizCommentPaths";
import { RecordsLoadError } from "@/features/records/ui/RecordsStates";
import { useFeatureGate } from "@/shared/lib/hooks/useFeatureFlag";

export function QuizCommentsPageClient() {
  const allowed = useFeatureGate("QUIZ_COMMENT");
  if (!allowed) return null;

  return (
    <Suspense>
      <QuizCommentsContent />
    </Suspense>
  );
}

function QuizCommentsContent() {
  const searchParams = useSearchParams();
  const quizSetId = toPositiveId(searchParams.get("quizSetId"));
  const quizId = toPositiveId(searchParams.get("quizId"));
  const targetCommentId = toPositiveId(searchParams.get("commentId"));

  if (quizSetId === null || quizId === null) {
    return <RecordsLoadError message="댓글을 불러오지 못했어요." />;
  }

  return (
    <QuizCommentsContainer
      // 같은 화면에서 다른 문항으로 넘어가면(알림 연속 탭) 상태를 처음부터 다시 잡는다.
      key={`${quizSetId}-${quizId}-${targetCommentId ?? ""}`}
      quizSetId={quizSetId}
      quizId={quizId}
      targetCommentId={targetCommentId}
      entry={toQuizCommentEntry(searchParams.get("from"))}
    />
  );
}

function toPositiveId(value: string | null): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}
