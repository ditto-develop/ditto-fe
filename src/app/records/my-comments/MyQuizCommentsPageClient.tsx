"use client";

import { MyQuizCommentsContainer } from "@/features/quiz-comment/containers/MyQuizCommentsContainer";
import { useFeatureGate } from "@/shared/lib/hooks/useFeatureFlag";

export function MyQuizCommentsPageClient() {
  const allowed = useFeatureGate("QUIZ_COMMENT");
  if (!allowed) return null;
  return <MyQuizCommentsContainer />;
}
