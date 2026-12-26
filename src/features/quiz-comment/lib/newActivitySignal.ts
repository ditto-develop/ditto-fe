const QUIZ_COMMENT_SEEN_EVENT = "ditto:quiz-comment-seen";

/** 새 반응을 본 것으로 남긴 뒤 부른다. 기록 탭 점·줄이 숫자를 다시 읽는다. */
export function notifyQuizCommentSeen(): void {
  window.dispatchEvent(new Event(QUIZ_COMMENT_SEEN_EVENT));
}

export function subscribeQuizCommentSeen(listener: () => void): () => void {
  window.addEventListener(QUIZ_COMMENT_SEEN_EVENT, listener);
  return () => window.removeEventListener(QUIZ_COMMENT_SEEN_EVENT, listener);
}
