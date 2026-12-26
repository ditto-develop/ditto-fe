"use client";

import styled from "styled-components";

import { formatBadgeCount } from "@/features/quiz-comment/lib/myCommentFormat";
import { Icon } from "@/shared/ui";

type MyQuizCommentsEntryProps = {
  newActivityCount: number;
  onOpen: () => void;
};

/**
 * 기록 탭 '내가 남긴 댓글' 줄(기획 QC-06). 새 답글·공감이 있으면 빨간 점과 '새 반응 N'.
 * 시안이 없어 지난 퀴즈 카드(PastRecordCard)와 같은 카드 모양으로 그린다.
 */
export function MyQuizCommentsEntry({ newActivityCount, onOpen }: MyQuizCommentsEntryProps) {
  return (
    <Card type="button" onClick={onOpen} data-testid="my-quiz-comments-entry">
      <Title>내가 남긴 댓글</Title>
      <Trailing>
        {newActivityCount > 0 && (
          <NewActivity>
            <Dot aria-hidden />새 반응 {formatBadgeCount(newActivityCount)}
          </NewActivity>
        )}
        <Chevron name="navigation.chevronRight" size={20} />
      </Trailing>
    </Card>
  );
}

const Card = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-4);
  border: none;
  border-radius: var(--radius-radi-4);
  background-color: var(--color-semantic-background-elevated-alternative);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
`;

const Title = styled.span`
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Trailing = styled.span`
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-1);
`;

const NewActivity = styled.span`
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-6px);
  font-size: var(--typography-label-2-font-size);
  font-weight: 600;
  line-height: var(--typography-label-2-line-height);
  letter-spacing: var(--typography-label-2-letter-spacing);
  color: var(--color-semantic-status-negative);
`;

const Dot = styled.span`
  width: var(--spacing-6px);
  height: var(--spacing-6px);
  border-radius: 50%;
  background-color: var(--color-semantic-status-negative);
`;

const Chevron = styled(Icon)`
  color: var(--color-semantic-label-alternative);
`;
