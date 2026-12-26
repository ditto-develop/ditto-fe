"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

import { toQuizCommentsReturnPath } from "@/features/quiz-comment/lib/quizCommentPaths";
import { ReportContainer } from "@/features/report";
import type { ReportSource } from "@/features/report";

const REPORT_SOURCES: readonly ReportSource[] = ["profile", "match-result", "chat-room", "quiz-comment"];

/** 진입 화면은 BE source code로 그대로 전달된다. 모르는 값이면 기본값(profile)을 쓴다. */
function toReportSource(value: string | null): ReportSource {
  return REPORT_SOURCES.find((source) => source === value) ?? "profile";
}

function ReportContent() {
  const searchParams = useSearchParams();
  // BE reportedMemberId는 int64다. 쿼리 값을 숫자로 변환해 넘긴다.
  const [reportedMemberId] = useState(() => Number(searchParams.get("userId")));
  const source = toReportSource(searchParams.get("source"));
  // 댓글 신고만 댓글 ID 를 싣는다. 다른 신고에 실으면 서버가 거부한다.
  const [quizCommentId] = useState(() =>
    source === "quiz-comment" ? Number(searchParams.get("quizCommentId")) : undefined,
  );
  const [backAfterCompleteFallback] = useState(() =>
    source === "quiz-comment" ? toQuizCommentsReturnPath(searchParams.get("returnTo")) : undefined,
  );

  return (
    <ReportContainer
      reportedMemberId={reportedMemberId}
      source={source}
      quizCommentId={quizCommentId}
      backAfterCompleteFallback={backAfterCompleteFallback}
    />
  );
}

export function ReportPageClient() {
  return (
    <Suspense>
      <ReportContent />
    </Suspense>
  );
}
