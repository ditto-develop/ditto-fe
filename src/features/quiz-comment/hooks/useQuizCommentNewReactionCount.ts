"use client";

import { useEffect, useSyncExternalStore } from "react";

import {
  getNewReactionCount,
  refreshNewReactionCount,
  subscribeNewReactionCount,
} from "@/features/quiz-comment/lib/newReactionCountStore";
import { useOnAppResume } from "@/shared/lib/hooks/useOnAppResume";

/**
 * 확인하지 않은 답글·공감 수(기획 QC-06). 화면이 뜰 때와 앱으로 돌아올 때 다시 읽는다.
 * `enabled` 가 false 면(플래그 꺼짐) 부르지 않고 0 이다. SSR 스냅샷은 0 이다.
 */
export function useQuizCommentNewReactionCount(enabled: boolean): number {
  const count = useSyncExternalStore(subscribeNewReactionCount, getNewReactionCount, () => 0);

  useEffect(() => {
    if (enabled) refreshNewReactionCount();
  }, [enabled]);

  useOnAppResume(() => {
    if (enabled) refreshNewReactionCount();
  });

  return enabled ? count : 0;
}
