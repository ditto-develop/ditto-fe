"use client";

import { useRouter } from "next/navigation";
import styled from "styled-components";

import { MainBottomNav } from "@/app/home/MainBottomNav";
import { useLoadMoreOnScroll } from "@/features/quiz-comment/hooks/useLoadMoreOnScroll";
import { useMyQuizComments } from "@/features/quiz-comment/hooks/useMyQuizComments";
import { quizCommentsPath } from "@/features/quiz-comment/lib/quizCommentPaths";
import type { MyQuizComment } from "@/features/quiz-comment/model/types";
import { MyQuizCommentCell } from "@/features/quiz-comment/ui/MyQuizCommentCell";
import { RecordsLoadError, RecordsTabSkeleton } from "@/features/records/ui/RecordsStates";
import { trackEvent } from "@/shared/lib/analytics";
import { goBackOr } from "@/shared/lib/navigation";
import { EmptyState, TopNavigation } from "@/shared/ui";

/**
 * 내가 남긴 댓글(기획 QC-07). 새 반응이 있는 칸이 먼저 온다(서버 정렬).
 * 칸을 누르면 그 대화를 댓글 화면에서 열고, 뒤로 가면 여기로 돌아온다. 시안이 없어 기록 화면 스타일로 그린다.
 */
export function MyQuizCommentsContainer() {
  const router = useRouter();
  const list = useMyQuizComments();
  const sentinelRef = useLoadMoreOnScroll(list.hasNext, list.loadMore);

  const open = (comment: MyQuizComment) => {
    trackEvent("quiz_comment_my_select", { has_new: comment.newReplyCount + comment.newReactionCount > 0 });
    list.keepNewMarksWhileOpening();
    router.push(
      quizCommentsPath({
        quizSetId: comment.quizSetId,
        quizId: comment.quizId,
        commentId: comment.commentId,
        from: "my_comments",
      }),
    );
  };

  return (
    <Page>
      <TopNavigation label="내가 남긴 댓글" onBack={() => goBackOr(router, "/records")} />

      <Body>
        {!list.loaded && list.loading && <RecordsTabSkeleton />}
        {!list.loaded && !list.loading && list.error && (
          <RecordsLoadError message="댓글을 불러오지 못했어요." onRetry={list.reload} />
        )}

        {list.loaded && list.comments.length === 0 && (
          <EmptySlot>
            <EmptyState icon="action.bubble" title="남긴 댓글이 없어요" />
          </EmptySlot>
        )}

        {list.comments.length > 0 && (
          <List>
            {list.comments.map((comment) => (
              <MyQuizCommentCell key={comment.commentId} comment={comment} onOpen={open} />
            ))}
            {list.hasNext && <Sentinel ref={sentinelRef} aria-hidden />}
          </List>
        )}
      </Body>

      <MainBottomNav />
    </Page>
  );
}

const Page = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  background-color: var(--color-semantic-background-normal-normal);
`;

/* 하단 탭(MainBottomNav)이 position: fixed 로 덮으므로 그만큼 비운다(기록 화면과 같은 값). */
const Body = styled.main`
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  max-width: var(--space-max);
  margin: 0 auto;
  padding: var(--space-1) 0 calc(72px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
`;

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
`;

const EmptySlot = styled.div`
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: var(--space-8) var(--space-4);
`;

const Sentinel = styled.div`
  height: var(--space-1);
`;
