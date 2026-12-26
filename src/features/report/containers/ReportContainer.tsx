"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useReportForm } from "@/features/report/hooks/useReportForm";
import { useReportTarget } from "@/features/report/hooks/useReportTarget";
import type { ReportResult, ReportSource } from "@/features/report/model/types";
import { ReportCompleteView } from "@/features/report/ui/ReportCompleteView";
import { ReportFormView } from "@/features/report/ui/ReportFormView";
import { goBackOr } from "@/shared/lib/navigation";

interface ReportContainerProps {
  /** BE reportedMemberId (int64). */
  reportedMemberId: number;
  source?: ReportSource;
  /** 퀴즈 결과 댓글 신고면 그 댓글 ID. 대상 표시도 댓글 작성자 프로필로 가져온다. */
  quizCommentId?: number;
  /** 있으면 신고를 마친 뒤 홈 대신 앞 화면으로 돌아간다. 히스토리가 없으면 이 주소로 간다. */
  backAfterCompleteFallback?: string;
}

/**
 * 신고 플로우 컨트롤러.
 * 7.1 신고/차단 → 7.1.1 신고 완료는 같은 라우트의 단계로 다룬다.
 * (완료 화면은 접수 직후에만 의미가 있어 별도 딥링크가 필요 없다.)
 */
export function ReportContainer({
  reportedMemberId,
  source = "profile",
  quizCommentId,
  backAfterCompleteFallback,
}: ReportContainerProps) {
  const router = useRouter();
  const { target } = useReportTarget(reportedMemberId, quizCommentId);
  const form = useReportForm({ reportedMemberId, targetNickname: target?.nickname ?? "", source, quizCommentId });
  const [result, setResult] = useState<ReportResult | null>(null);

  const handleSubmit = async () => {
    const submitted = await form.submit();
    if (submitted) setResult(submitted);
  };

  if (result) {
    // 댓글 신고는 댓글 화면으로 돌아간다. 다시 그리면서 목록을 새로 받아 차단된 사람의 댓글이 빠진다.
    const confirm = backAfterCompleteFallback
      ? () => goBackOr(router, backAfterCompleteFallback)
      : () => router.push("/home");
    return <ReportCompleteView result={result} onConfirm={confirm} />;
  }

  return (
    <ReportFormView
      target={target}
      form={form}
      onCancel={() => {
        const returnTo = new URLSearchParams(window.location.search).get("returnTo");
        if (returnTo && /^\/chat\/group\/\d+\/?\?member=\d+$/.test(returnTo)) {
          router.replace(returnTo);
        } else {
          router.back();
        }
      }}
      onSubmit={handleSubmit}
    />
  );
}
