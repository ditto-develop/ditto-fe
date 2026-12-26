import { QuizCommentsPageClient } from "./QuizCommentsPageClient";

/**
 * 퀴즈 결과 댓글 화면. `?quizSetId&quizId&commentId` 쿼리로 받는다. 서버 답글 알림 딥링크와 같은 주소다.
 * 동적 세그먼트를 쓰지 않는 이유는 `app/report/page.tsx` 와 같다.
 */
export default function QuizCommentsPage() {
  return <QuizCommentsPageClient />;
}
