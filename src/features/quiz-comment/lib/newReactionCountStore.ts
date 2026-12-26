import { getQuizCommentNewReactionCount } from "@/features/quiz-comment/api/quizCommentApi";
import { describeError } from "@/shared/lib/api/apiError";

/*
 * 확인하지 않은 답글·공감 수(기획 '새 반응'). 하단 '기록' 탭 점과 기록 탭 줄이 같은 값을 본다.
 * chatUnreadStore 처럼 값은 여기 하나만 두고, 화면은 구독만 한다.
 */

let count = 0;
let inFlight: Promise<void> | null = null;
let staleAfterInFlight = false;
const listeners = new Set<() => void>();

export function getNewReactionCount(): number {
  return count;
}

export function subscribeNewReactionCount(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 화면이 뜰 때·앱으로 돌아올 때. 이미 읽는 중이면 그 결과를 같이 쓴다. */
export function refreshNewReactionCount(): void {
  if (inFlight) return;
  inFlight = getQuizCommentNewReactionCount()
    .then((result) => setCount(result.count))
    // 점 하나로 화면을 막을 일은 아니다. 실패하면 직전 값을 둔다.
    .catch((err: unknown) => console.error("[newReactionCountStore] 조회 실패:", describeError(err)))
    .finally(() => {
      inFlight = null;
      if (!staleAfterInFlight) return;
      staleAfterInFlight = false;
      refreshNewReactionCount();
    });
}

/** 새 반응을 본 것으로 남긴 뒤. 읽는 중이던 값은 확인 전 숫자일 수 있어 끝나면 한 번 더 읽는다. */
export function refreshNewReactionCountAfterSeen(): void {
  if (inFlight) {
    staleAfterInFlight = true;
    return;
  }
  refreshNewReactionCount();
}

function setCount(next: number): void {
  if (next === count) return;
  count = next;
  listeners.forEach((listener) => listener());
}
