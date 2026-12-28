"use client";

import styled, { css } from "styled-components";

import { QUIZ_COMMENT_PLACEHOLDER } from "@/features/quiz-comment/model/placeholders";
import type { QuizComment, QuizCommentReactionType } from "@/features/quiz-comment/model/types";
import { QuizCommentReactionBar } from "@/features/quiz-comment/ui/QuizCommentReactionBar";
import { minimumHitArea } from "@/features/quiz-comment/ui/hitArea";
import { DEFAULT_AVATAR_URL, toAvatarImageUrl } from "@/shared/lib/avatar";
import { Icon } from "@/shared/ui";

export type QuizCommentItemActions = {
  onReply: (comment: QuizComment) => void;
  onReact: (comment: QuizComment, type: QuizCommentReactionType, turnOn: boolean) => void;
  /** ⋯ 메뉴. 없으면 버튼을 그리지 않는다. */
  onMenu?: (comment: QuizComment) => void;
  /** 아바타·닉네임을 눌렀을 때. 없으면 누를 수 없다. */
  onAuthor?: (comment: QuizComment) => void;
  onShowReactors: (comment: QuizComment, type: QuizCommentReactionType) => void;
};

type QuizCommentItemProps = QuizCommentItemActions & {
  comment: QuizComment;
  /** 공감 요청을 기다리는 댓글. */
  reacting: boolean;
  /** 알림·내 댓글에서 열어 잠깐 강조할 댓글. */
  highlightedId: number | null;
};

/** 첫 댓글 한 칸과 그 아래 답글들(기획 QC-02). 답글은 쓴 순으로 모두 펼친다. */
export function QuizCommentItem({ comment, reacting, highlightedId, ...actions }: QuizCommentItemProps) {
  return (
    <Thread data-testid="quiz-comment">
      <CommentBody comment={comment} highlighted={highlightedId === comment.commentId} actions={actions} />

      {comment.status === "NORMAL" && (
        <Indented>
          <QuizCommentReactionBar
            reactions={comment.reactions}
            pending={reacting}
            onToggle={(type, turnOn) => actions.onReact(comment, type, turnOn)}
            onShowReactors={(type) => actions.onShowReactors(comment, type)}
            onReply={() => actions.onReply(comment)}
          />
        </Indented>
      )}

      {comment.replies.length > 0 && (
        <Replies>
          {comment.replies.map((reply) => (
            <ReplyCard
              key={reply.commentId}
              data-testid="quiz-comment-reply"
              $highlighted={highlightedId === reply.commentId}
            >
              <CommentBody comment={reply} highlighted={false} actions={actions} compact />
            </ReplyCard>
          ))}
        </Replies>
      )}
    </Thread>
  );
}

type CommentBodyProps = {
  comment: QuizComment;
  highlighted: boolean;
  actions: QuizCommentItemActions;
  compact?: boolean;
};

function CommentBody({ comment, highlighted, actions, compact = false }: CommentBodyProps) {
  const { author } = comment;

  if (comment.status !== "NORMAL" || !author) {
    // 서버는 NORMAL 이면 작성자를 늘 준다. 작성자 없는 NORMAL 은 탈퇴처럼 지워진 것으로 본다.
    const placeholderStatus = comment.status === "NORMAL" ? "DELETED" : comment.status;
    return (
      <Body data-comment-id={comment.commentId} $highlighted={highlighted}>
        <Placeholder $compact={compact}>{QUIZ_COMMENT_PLACEHOLDER[placeholderStatus]}</Placeholder>
      </Body>
    );
  }

  const openAuthor = actions.onAuthor ? () => actions.onAuthor?.(comment) : undefined;

  return (
    <Body data-comment-id={comment.commentId} $highlighted={highlighted}>
      <Header>
        <AuthorButton type="button" onClick={openAuthor} disabled={!openAuthor} aria-label={`${author.nickname} 프로필`}>
          <AvatarImage
            src={toAvatarImageUrl(author.profileImageUrl) ?? DEFAULT_AVATAR_URL}
            alt=""
            $compact={compact}
          />
          <Nickname>{author.nickname}</Nickname>
        </AuthorButton>
        {comment.authorChoice && <ChoiceChip>{comment.authorChoice.content}</ChoiceChip>}
        {actions.onMenu && (
          <MenuButton type="button" aria-label="댓글 메뉴" onClick={() => actions.onMenu?.(comment)}>
            <Icon name="action.moreVertical" size={18} />
          </MenuButton>
        )}
      </Header>
      <Content $compact={compact}>{comment.content}</Content>
    </Body>
  );
}

const Thread = styled.article`
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4) 0;
  border-bottom: 1px solid var(--color-semantic-line-normal-alternative);
`;

const Body = styled.div<{ $highlighted: boolean }>`
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  /* 강조 색 안쪽 여백. 자리는 음수 margin 으로 그대로 두고, 강조가 풀릴 때 박스가 줄지 않게 늘 둔다. */
  margin: calc(-1 * var(--space-2));
  padding: var(--space-2);
  border-radius: var(--space-2);
  transition: background-color 0.6s ease-out;
  ${({ $highlighted }) =>
    $highlighted &&
    css`
      background-color: var(--color-semantic-inverse-primary);
    `}
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
`;

const AuthorButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`;

const AvatarImage = styled.img<{ $compact: boolean }>`
  flex-shrink: 0;
  width: ${({ $compact }) => ($compact ? "var(--space-5)" : "var(--space-6)")};
  height: ${({ $compact }) => ($compact ? "var(--space-5)" : "var(--space-6)")};
  border-radius: 50%;
  object-fit: cover;
  background-color: var(--color-semantic-fill-normal);
`;

const Nickname = styled.span`
  overflow: hidden;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 700;
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ChoiceChip = styled.span`
  flex-shrink: 0;
  max-width: 40%;
  overflow: hidden;
  padding: 0 var(--spacing-6px);
  border-radius: var(--spacing-6px);
  background-color: var(--color-semantic-fill-normal);
  font-size: var(--typography-caption-1-font-size);
  font-weight: 500;
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-neutral);
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const MenuButton = styled.button`
  ${minimumHitArea}

  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  padding: var(--space-1);
  border: none;
  background: none;
  color: var(--color-semantic-label-alternative);
  cursor: pointer;
`;

/* 본문은 아바타 오른쪽 선에 맞춘다(시안). 아바타 폭 + 간격만큼 민다. */
const Content = styled.p<{ $compact: boolean }>`
  margin: 0;
  padding-left: calc(${({ $compact }) => ($compact ? "var(--space-5)" : "var(--space-6)")} + var(--space-2));
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: var(--typography-body-2-normal-font-weight);
  line-height: var(--typography-body-2-normal-line-height);
  letter-spacing: var(--typography-body-2-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
  overflow-wrap: anywhere;
`;

const Indented = styled.div`
  padding-left: calc(var(--space-6) + var(--space-2));
`;

/* 답글이 달려 자리만 남은 첫 댓글은 다른 댓글 본문처럼 아바타 오른쪽 선에 맞춘다. 답글 카드 안에서는 들이지 않는다. */
const Placeholder = styled.p<{ $compact: boolean }>`
  margin: 0;
  padding-left: ${({ $compact }) => ($compact ? "0" : "calc(var(--space-6) + var(--space-2))")};
  font-size: var(--typography-body-2-normal-font-size);
  line-height: var(--typography-body-2-normal-line-height);
  letter-spacing: var(--typography-body-2-normal-letter-spacing);
  color: var(--color-semantic-label-assistive);
`;

const Replies = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-left: calc(var(--space-6) + var(--space-2));
`;

/* 답글은 카드째 강조한다. 안쪽만 칠하면 카드 안에 카드가 생긴 것처럼 보인다. */
const ReplyCard = styled.div<{ $highlighted: boolean }>`
  padding: var(--space-3);
  border-radius: var(--space-3);
  background-color: ${({ $highlighted }) =>
    $highlighted ? "var(--color-semantic-inverse-primary)" : "var(--color-semantic-background-normal-alternative)"};
  transition: background-color 0.6s ease-out;
`;
