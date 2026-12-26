"use client";

import styled from "styled-components";

import {
  formatMyCommentMeta,
  formatNewRepliesAndReactions,
  replyContextLabel,
} from "@/features/quiz-comment/lib/myCommentFormat";
import { QUIZ_COMMENT_PLACEHOLDER } from "@/features/quiz-comment/model/placeholders";
import type { MyQuizComment } from "@/features/quiz-comment/model/types";

type MyQuizCommentCellProps = {
  comment: MyQuizComment;
  onOpen: (comment: MyQuizComment) => void;
};

/**
 * 내 댓글 화면 한 칸(기획 QC-07). 주·질문, 내 답, 내 글, 공감, 최근 답글과 답글 수, 새 반응을 보인다.
 * 답글 칸은 공감이 없고 머리에 '{닉네임}님 댓글에 남긴 답글'을 단다. 지우기는 이 화면에 두지 않는다.
 */
export function MyQuizCommentCell({ comment, onOpen }: MyQuizCommentCellProps) {
  const newMarks = formatNewRepliesAndReactions(comment.newReplyCount, comment.newReactionCount);
  const replyContext = replyContextLabel(comment);

  return (
    <Cell type="button" onClick={() => onOpen(comment)} data-testid="my-quiz-comment">
      <TopRow>
        <Meta>{formatMyCommentMeta(comment)}</Meta>
        {newMarks && (
          <NewMarks>
            <Dot aria-hidden />
            {newMarks}
          </NewMarks>
        )}
      </TopRow>
      <Question>{comment.question}</Question>

      <Mine>
        {replyContext && <ReplyContext>{replyContext}</ReplyContext>}
        {comment.myChoice && <ChoiceChip>내 답 · {comment.myChoice.content}</ChoiceChip>}
        {comment.status === "NORMAL" ? (
          <Content>{comment.content}</Content>
        ) : (
          <Placeholder>{QUIZ_COMMENT_PLACEHOLDER[comment.status]}</Placeholder>
        )}
        {comment.reactions.length > 0 && (
          <Reactions aria-label="받은 공감">
            {comment.reactions.map((reaction) => (
              <ReactionChip key={reaction.type}>
                <span aria-hidden>{reaction.emoji}</span>
                {reaction.count}
              </ReactionChip>
            ))}
          </Reactions>
        )}
      </Mine>

      {comment.latestReply && (
        <LatestReply>
          <ReplyAuthor>{comment.latestReply.nickname}</ReplyAuthor>
          <ReplyContent>{comment.latestReply.content}</ReplyContent>
          <ReplyCount>답글 {comment.replyCount}</ReplyCount>
        </LatestReply>
      )}
    </Cell>
  );
}

const Cell = styled.button`
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-4);
  border: none;
  border-radius: var(--radius-radi-4);
  background-color: var(--color-semantic-background-elevated-alternative);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  &:active {
    background-color: var(--color-semantic-fill-normal);
  }
`;

const TopRow = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
`;

const Meta = styled.span`
  font-size: var(--typography-label-2-font-size);
  font-weight: 500;
  line-height: var(--typography-label-2-line-height);
  letter-spacing: var(--typography-label-2-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const NewMarks = styled.span`
  display: inline-flex;
  flex-shrink: 0;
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

const Question = styled.span`
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: var(--typography-headline-2-font-size);
  font-weight: var(--typography-headline-2-font-weight);
  line-height: var(--typography-headline-2-line-height);
  letter-spacing: var(--typography-headline-2-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Mine = styled.span`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
`;

const ReplyContext = styled.span`
  font-size: var(--typography-caption-1-font-size);
  font-weight: var(--typography-caption-1-font-weight);
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const ChoiceChip = styled.span`
  padding: 0 var(--spacing-6px);
  border-radius: var(--spacing-6px);
  background-color: var(--color-semantic-fill-normal);
  font-size: var(--typography-caption-1-font-size);
  font-weight: 500;
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-neutral);
`;

const Content = styled.span`
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: var(--typography-body-2-normal-font-weight);
  line-height: var(--typography-body-2-normal-line-height);
  letter-spacing: var(--typography-body-2-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
  overflow-wrap: anywhere;
`;

const Placeholder = styled(Content)`
  color: var(--color-semantic-label-assistive);
`;

const Reactions = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
`;

const ReactionChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 0 var(--space-2);
  border: 1px solid var(--color-semantic-line-normal-normal);
  border-radius: var(--space-3);
  font-size: var(--typography-caption-1-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-1-line-height);
  color: var(--color-semantic-label-normal);
`;

const LatestReply = styled.span`
  display: flex;
  align-items: center;
  gap: var(--spacing-6px);
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--space-2);
  background-color: var(--color-semantic-background-normal-normal);
  font-size: var(--typography-caption-1-font-size);
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
`;

const ReplyAuthor = styled.span`
  flex-shrink: 0;
  font-weight: 700;
  color: var(--color-semantic-label-normal);
`;

const ReplyContent = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--color-semantic-label-neutral);
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ReplyCount = styled.span`
  flex-shrink: 0;
  color: var(--color-semantic-label-alternative);
`;
