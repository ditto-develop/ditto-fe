"use client";

import { useCurrentWebQuiz } from "@/features/web-quiz/hooks/useCurrentWebQuiz";
import { WebQuizFlow } from "@/features/web-quiz/ui/WebQuizFlow";

export function WebQuizPage() {
  const [quiz, retry] = useCurrentWebQuiz();
  return <WebQuizFlow quiz={quiz} onRetry={retry} />;
}
