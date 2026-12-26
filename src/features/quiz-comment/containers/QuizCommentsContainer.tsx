"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styled from "styled-components";

import { useToast } from "@/context/ToastContext";
import { CHAT_KEYBOARD_ANIMATION_MS, useChatKeyboardInset } from "@/features/chat/hooks/useChatKeyboardInset";
import { useLoadMoreOnScroll } from "@/features/quiz-comment/hooks/useLoadMoreOnScroll";
import { useMarkConversationsSeen } from "@/features/quiz-comment/hooks/useMarkConversationsSeen";
import { useQuizCommentActions } from "@/features/quiz-comment/hooks/useQuizCommentActions";
import { useQuizCommentMenus } from "@/features/quiz-comment/hooks/useQuizCommentMenus";
import { useQuizComments } from "@/features/quiz-comment/hooks/useQuizComments";
import { useTargetCommentHighlight } from "@/features/quiz-comment/hooks/useTargetCommentHighlight";
import { quizRecordPath } from "@/features/quiz-comment/lib/quizCommentPaths";
import { QUIZ_COMMENT_ERROR_CODE } from "@/features/quiz-comment/model/errorCodes";
import { QUIZ_COMMENT_PLACEHOLDER } from "@/features/quiz-comment/model/placeholders";
import type { QuizComment } from "@/features/quiz-comment/model/types";
import { QuizCommentComposer } from "@/features/quiz-comment/ui/QuizCommentComposer";
import { QuizCommentItem, type QuizCommentItemActions } from "@/features/quiz-comment/ui/QuizCommentItem";
import { QuizCommentOverlays } from "@/features/quiz-comment/ui/QuizCommentOverlays";
import { QuizCommentQuestionCard } from "@/features/quiz-comment/ui/QuizCommentQuestionCard";
import { useQuizRecordDetail } from "@/features/records/hooks/useQuizRecords";
import { RecordDetailSkeleton, RecordsLoadError } from "@/features/records/ui/RecordsStates";
import { trackEvent } from "@/shared/lib/analytics";
import type { QuizCommentEntry } from "@/shared/lib/analytics/events";
import { goBackFromEntryScreen } from "@/shared/lib/navigation";
import { EmptyState, TopNavigation } from "@/shared/ui";

/** 다시 시도해도 결과가 같은 오류. 다시 시도 버튼을 두지 않는다. */
const NON_RETRYABLE_ERROR_MESSAGE: Record<string, string> = {
  [QUIZ_COMMENT_ERROR_CODE.NOT_OPEN]: "결과가 공개된 뒤에 댓글을 볼 수 있어요.",
  [QUIZ_COMMENT_ERROR_CODE.NOT_PARTICIPANT]: "이 퀴즈를 끝까지 푼 사람만 댓글을 볼 수 있어요.",
};

export type QuizCommentsContainerProps = {
  quizSetId: number;
  quizId: number;
  /** 알림·내 댓글에서 열었으면 그 댓글(답글이어도 된다). */
  targetCommentId: number | null;
  entry: QuizCommentEntry;
};

/** 문항 하나의 댓글 화면 '이야기'(기획 QC-02). */
export function QuizCommentsContainer({ quizSetId, quizId, targetCommentId, entry }: QuizCommentsContainerProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const keyboardInset = useChatKeyboardInset();
  const record = useQuizRecordDetail(quizSetId);
  const list = useQuizComments(quizSetId, quizId, targetCommentId);
  const [replyTarget, setReplyTarget] = useState<QuizComment | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const notifyTargetGone = useCallback(() => showToast(QUIZ_COMMENT_PLACEHOLDER.DELETED, "info"), [showToast]);
  const highlightedId = useTargetCommentHighlight(list.targetSearch, targetCommentId, notifyTargetGone);
  // 답글 대상이 지워지거나 차단·가려져 목록에서 정상 댓글이 아니게 되면 답글 모드를 푼다.
  const replyTo = replyTarget && isReplyable(list.comments, replyTarget.commentId) ? replyTarget : null;

  useMarkConversationsSeen(list.comments);

  useEffect(() => {
    trackEvent("quiz_comment_open", { entry });
  }, [entry]);

  const onWritten = useCallback((created: QuizComment) => {
    setReplyTarget(null);
    if (created.parentCommentId === null) scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const { submit, react, reactingIds } = useQuizCommentActions({ quizSetId, quizId, list, replyTo, onWritten });
  const menus = useQuizCommentMenus({ list });
  const sentinelRef = useLoadMoreOnScroll(list.nextCursor !== null && !list.loadingMore, list.loadMore);

  const question = record.data?.answers.find((answer) => answer.quizId === quizId) ?? null;
  const itemActions: QuizCommentItemActions = {
    onReply: (comment) => {
      setReplyTarget(comment);
      inputRef.current?.focus();
    },
    onReact: react,
    ...menus.actions,
  };

  return (
    <Page $keyboardInset={keyboardInset}>
      <TopNavigation label="이야기" onBack={() => goBackFromEntryScreen(router, quizRecordPath(quizSetId))} />

      <Scroll ref={scrollRef}>
        {list.loading && !list.loaded && <RecordDetailSkeleton />}
        {!list.loaded && list.errorCode !== null && (
          <LoadError errorCode={list.errorCode} onRetry={list.reload} />
        )}

        {list.loaded && (
          <Content>
            {question && <QuizCommentQuestionCard question={question} />}
            <CountLabel>댓글 {list.commentCount}</CountLabel>

            {list.comments.length === 0 ? (
              <EmptySlot>
                <EmptyState
                  icon="action.bubble"
                  title="아직 댓글이 없어요"
                  description="왜 그 답을 골랐는지 먼저 들려주세요"
                />
              </EmptySlot>
            ) : (
              <div>
                {list.comments.map((comment) => (
                  <QuizCommentItem
                    key={comment.commentId}
                    comment={comment}
                    reacting={reactingIds.has(comment.commentId)}
                    highlightedId={highlightedId}
                    {...itemActions}
                  />
                ))}
              </div>
            )}
            {list.nextCursor !== null && <Sentinel ref={sentinelRef} aria-hidden />}
          </Content>
        )}
      </Scroll>

      {list.loaded && (
        <QuizCommentComposer
          inputRef={inputRef}
          replyToNickname={replyTo?.author?.nickname ?? null}
          keyboardOpen={keyboardInset > 0}
          onCancelReply={() => setReplyTarget(null)}
          onSubmit={submit}
        />
      )}

      <QuizCommentOverlays menus={menus} />
    </Page>
  );
}

function LoadError({ errorCode, onRetry }: { errorCode: string; onRetry: () => void }) {
  const nonRetryableMessage = NON_RETRYABLE_ERROR_MESSAGE[errorCode];
  if (nonRetryableMessage) return <RecordsLoadError message={nonRetryableMessage} />;
  return <RecordsLoadError message="댓글을 불러오지 못했어요." onRetry={onRetry} />;
}

function isReplyable(comments: QuizComment[], commentId: number): boolean {
  return comments.some((comment) => comment.commentId === commentId && comment.status === "NORMAL");
}

/* 채팅방과 같은 방식으로 iOS 키보드 높이만큼 줄인다(useChatKeyboardInset). */
const Page = styled.div<{ $keyboardInset: number }>`
  display: flex;
  flex-direction: column;
  height: ${({ $keyboardInset }) => `calc(100dvh - ${$keyboardInset}px)`};
  overflow: hidden;
  background-color: var(--color-semantic-background-normal-normal);
  transition: height ${CHAT_KEYBOARD_ANIMATION_MS}ms ease-out;
`;

const Scroll = styled.div`
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
`;

const Content = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--space-max);
  margin: 0 auto;
  padding: var(--space-1) var(--space-4) var(--space-6);
  box-sizing: border-box;
`;

const CountLabel = styled.h3`
  margin: var(--space-5) 0 0;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 700;
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const EmptySlot = styled.div`
  padding: var(--space-10) 0;
`;

const Sentinel = styled.div`
  height: var(--space-1);
`;
