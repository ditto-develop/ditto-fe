"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styled from "styled-components";

import { useToast } from "@/context/ToastContext";
import { CHAT_KEYBOARD_ANIMATION_MS, useChatKeyboardInset } from "@/features/chat/hooks/useChatKeyboardInset";
import { markQuizCommentSeen } from "@/features/quiz-comment/api/quizCommentApi";
import { useQuizCommentActions } from "@/features/quiz-comment/hooks/useQuizCommentActions";
import { useQuizCommentMenus } from "@/features/quiz-comment/hooks/useQuizCommentMenus";
import { useQuizComments } from "@/features/quiz-comment/hooks/useQuizComments";
import { QUIZ_COMMENT_ERROR_CODE } from "@/features/quiz-comment/model/errorCodes";
import type { QuizComment } from "@/features/quiz-comment/model/types";
import { QuizCommentComposer } from "@/features/quiz-comment/ui/QuizCommentComposer";
import { QuizCommentItem, type QuizCommentItemActions } from "@/features/quiz-comment/ui/QuizCommentItem";
import { QuizCommentQuestionCard } from "@/features/quiz-comment/ui/QuizCommentQuestionCard";
import { useQuizRecordDetail } from "@/features/records/hooks/useQuizRecords";
import { RecordDetailSkeleton, RecordsLoadError } from "@/features/records/ui/RecordsStates";
import { trackEvent } from "@/shared/lib/analytics";
import type { QuizCommentEntry } from "@/shared/lib/analytics/events";
import { goBackOr } from "@/shared/lib/navigation";
import { EmptyState, TopNavigation } from "@/shared/ui";

/** 알림으로 연 댓글을 강조해 두는 시간. */
const HIGHLIGHT_MS = 2000;

/** 다시 시도해도 결과가 같은 오류. 다시 시도 버튼을 두지 않는다. */
const FINAL_ERROR_MESSAGE: Record<string, string> = {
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
  const [replyTo, setReplyTo] = useState<QuizComment | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const notifyMissingTarget = useCallback(() => showToast("삭제된 댓글이에요", "info"), [showToast]);
  const highlightedId = useTargetComment(list.targetFound, targetCommentId, notifyMissingTarget);

  useEffect(() => {
    trackEvent("quiz_comment_open", { entry });
  }, [entry]);

  // 대화를 열면 그 대화의 새 반응을 본 것으로 남긴다. 내가 참여하지 않은 대화면 서버가 403 을 주는데 무시한다.
  useEffect(() => {
    if (targetCommentId === null || !list.loaded) return;
    markQuizCommentSeen(targetCommentId).catch(() => undefined);
  }, [targetCommentId, list.loaded]);

  const onWritten = useCallback((created: QuizComment) => {
    setReplyTo(null);
    if (created.parentCommentId === null) scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const { submit, react, reactingId } = useQuizCommentActions({ quizSetId, quizId, list, replyTo, onWritten });
  const menus = useQuizCommentMenus({ list });
  const sentinelRef = useLoadMoreOnScroll(list.nextCursor !== null && !list.loadingMore, list.loadMore);

  const question = record.data?.answers.find((answer) => answer.quizId === quizId) ?? null;
  const itemActions: QuizCommentItemActions = {
    onReply: (comment) => {
      setReplyTo(comment);
      inputRef.current?.focus();
    },
    onReact: react,
    ...menus.actions,
  };

  return (
    <Page $keyboardInset={keyboardInset}>
      <TopNavigation label="이야기" onBack={() => goBackOr(router, `/records/${quizSetId}`)} />

      <Scroll ref={scrollRef}>
        {list.loading && !list.loaded && <RecordDetailSkeleton />}
        {!list.loaded && list.errorCode !== null && (
          <RecordsLoadError
            message={FINAL_ERROR_MESSAGE[list.errorCode] ?? "댓글을 불러오지 못했어요."}
            onRetry={FINAL_ERROR_MESSAGE[list.errorCode] ? undefined : list.reload}
          />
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
                    reacting={reactingId === comment.commentId}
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
          onCancelReply={() => setReplyTo(null)}
          onSubmit={submit}
        />
      )}

      {menus.overlays}
    </Page>
  );
}

/**
 * 열 때 받은 댓글을 찾으면 그 자리로 스크롤해 잠깐 강조하고, 못 찾으면(지워졌거나 더 아래 있음) 한 번 알린다.
 * 강조 중인 댓글 id 를 돌려준다.
 */
function useTargetComment(found: boolean | null, targetCommentId: number | null, onMissing: () => void) {
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (found === null || targetCommentId === null || handled.current) return;
    handled.current = true;
    if (!found) {
      onMissing();
      return;
    }
    document
      .querySelector(`[data-comment-id="${targetCommentId}"]`)
      ?.scrollIntoView({ block: "center" });
    setHighlightedId(targetCommentId);
  }, [found, targetCommentId, onMissing]);

  useEffect(() => {
    if (highlightedId === null) return undefined;
    const timer = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  return highlightedId;
}

/** 목록 끝의 빈 칸이 보이면 다음 페이지를 받는다. */
function useLoadMoreOnScroll(enabled: boolean, loadMore: () => void) {
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled || !sentinel) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((item) => item.isIntersecting)) loadMore();
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [enabled, sentinel, loadMore]);

  return setSentinel;
}

/* 채팅방과 같은 방식으로 iOS 키보드 높이만큼 줄인다(useChatKeyboardInset). */
const Page = styled.div<{ $keyboardInset: number }>`
  display: flex;
  flex-direction: column;
  height: ${({ $keyboardInset }) => `calc(100dvh - ${$keyboardInset}px)`};
  overflow: hidden;
  background-color: var(--color-semantic-background-normal-normal);
  transition: height ${CHAT_KEYBOARD_ANIMATION_MS}ms ease-out;
  --quiz-comment-composer-bottom-padding: ${({ $keyboardInset }) =>
    $keyboardInset > 0 ? "var(--space-3)" : "calc(var(--space-3) + env(safe-area-inset-bottom, 0px))"};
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
