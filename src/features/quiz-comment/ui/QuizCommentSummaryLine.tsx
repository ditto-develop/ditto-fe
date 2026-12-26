"use client";

import styled from "styled-components";

import type { QuizCommentSummary } from "@/features/quiz-comment/model/types";
import { minimumHitArea } from "@/features/quiz-comment/ui/hitArea";

type QuizCommentSummaryLineProps = {
  /** 이 문항에 아직 아무도 쓰지 않았으면 서버가 줄을 주지 않는다. */
  summary: QuizCommentSummary | undefined;
  onOpen: () => void;
};

/**
 * 결과 화면 문항 아래 한 줄(기획 QC-01). 왼쪽은 눌린 공감 이모지와 합계, 오른쪽은 댓글 화면으로 가는 링크.
 * 댓글은 있는데 공감이 0 이면 왼쪽을 비운다.
 */
export function QuizCommentSummaryLine({ summary, onOpen }: QuizCommentSummaryLineProps) {
  const commentCount = summary?.commentCount ?? 0;

  if (commentCount === 0) {
    return (
      <Line data-testid="quiz-comment-summary">
        <Muted>아직 댓글이 없어요</Muted>
        <LinkButton type="button" onClick={onOpen}>
          첫 댓글 남기기
        </LinkButton>
      </Line>
    );
  }

  const reactionCount = summary?.reactionCount ?? 0;

  return (
    <Line data-testid="quiz-comment-summary">
      {reactionCount > 0 ? (
        <Reactions aria-label={`공감 ${reactionCount}개`}>
          <span aria-hidden>{summary?.reactions.map((reaction) => reaction.emoji).join("")}</span>
          <span>{reactionCount}</span>
        </Reactions>
      ) : (
        <span />
      )}
      <LinkButton type="button" onClick={onOpen}>
        댓글 {commentCount}개 보기
      </LinkButton>
    </Line>
  );
}

const Line = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: var(--space-5);
`;

const Muted = styled.span`
  font-size: var(--typography-caption-1-font-size);
  font-weight: var(--typography-caption-1-font-weight);
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const Reactions = styled(Muted)`
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
`;

const LinkButton = styled.button`
  ${minimumHitArea}

  flex-shrink: 0;
  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  font-size: var(--typography-caption-1-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-normal);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
`;
