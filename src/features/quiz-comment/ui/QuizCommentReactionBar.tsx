"use client";

import { useCallback, useState } from "react";
import styled from "styled-components";

import { QUIZ_COMMENT_REACTIONS } from "@/features/quiz-comment/model/reactions";
import type {
  QuizCommentReactionCount,
  QuizCommentReactionType,
} from "@/features/quiz-comment/model/types";
import { minimumHitArea } from "@/features/quiz-comment/ui/hitArea";
import { QuizCommentReactorsBubble } from "@/features/quiz-comment/ui/QuizCommentReactorsBubble";
import { useLongPress } from "@/shared/hooks/useLongPress";
import { trackEvent } from "@/shared/lib/analytics";

type QuizCommentReactionBarProps = {
  commentId: number;
  reactions: QuizCommentReactionCount[];
  /** 서버 응답을 기다리는 동안 다시 누르지 못하게 한다. */
  pending: boolean;
  /** turnOn 이 true 면 켜고 false 면 끈다. */
  onToggle: (type: QuizCommentReactionType, turnOn: boolean) => void;
  onReply: () => void;
};

/**
 * 첫 댓글 아래 줄. 받은 공감 칩, 공감 고르기 버튼, '답글 달기'를 둔다. 칩을 누르면 내 공감을 켜고 끄고,
 * 길게 누르면 누른 사람을 보여 준다.
 * 공감 고르기는 4종을 작은 메뉴로 띄운다(기획 QC-02, 시안 '이야기').
 */
export function QuizCommentReactionBar({
  commentId,
  reactions,
  pending,
  onToggle,
  onReply,
}: QuizCommentReactionBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reactorsType, setReactorsType] = useState<QuizCommentReactionType | null>(null);
  // 말풍선을 연 칩이 공감 취소로 사라지면 닫는다. 그대로 두면 그 칩이 다시 생길 때 저절로 열린다.
  if (reactorsType !== null && !reactions.some((item) => item.type === reactorsType)) {
    setReactorsType(null);
  }
  const reactedTypes = new Set(reactions.filter((item) => item.reactedByMe).map((item) => item.type));

  const toggle = (type: QuizCommentReactionType) => {
    setPickerOpen(false);
    if (pending) return;
    onToggle(type, !reactedTypes.has(type));
  };

  const closeReactors = useCallback(() => setReactorsType(null), []);

  const openReactors = (type: QuizCommentReactionType) => {
    setPickerOpen(false);
    trackEvent("quiz_comment_reactors_open", { reaction: type });
    setReactorsType(type);
  };

  return (
    <Bar>
      {reactions.map((reaction) => (
        <ChipAnchor key={reaction.type}>
          <ReactionChip
            reaction={reaction}
            disabled={pending}
            onToggle={() => toggle(reaction.type)}
            onLongPress={() => openReactors(reaction.type)}
          />
          {reactorsType === reaction.type && (
            <QuizCommentReactorsBubble commentId={commentId} reaction={reaction} onClose={closeReactors} />
          )}
        </ChipAnchor>
      ))}

      <PickerAnchor>
        <AddButton
          type="button"
          aria-label="공감 남기기"
          aria-expanded={pickerOpen}
          disabled={pending}
          onClick={() => setPickerOpen((open) => !open)}
        >
          <AddReactionIcon />
        </AddButton>
        {pickerOpen && (
          <>
            <Dismiss aria-hidden onClick={() => setPickerOpen(false)} />
            <Picker role="menu" data-testid="quiz-comment-reaction-picker">
              {QUIZ_COMMENT_REACTIONS.map((option) => (
                <PickerItem
                  key={option.type}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={reactedTypes.has(option.type)}
                  $mine={reactedTypes.has(option.type)}
                  onClick={() => toggle(option.type)}
                >
                  <PickerEmoji aria-hidden>{option.emoji}</PickerEmoji>
                  {option.label}
                </PickerItem>
              ))}
            </Picker>
          </>
        )}
      </PickerAnchor>

      <ReplyButton type="button" onClick={onReply}>
        답글 달기
      </ReplyButton>
    </Bar>
  );
}

type ReactionChipProps = {
  reaction: QuizCommentReactionCount;
  disabled: boolean;
  onToggle: () => void;
  onLongPress: () => void;
};

function ReactionChip({ reaction, disabled, onToggle, onLongPress }: ReactionChipProps) {
  const { handlers } = useLongPress(onLongPress);
  return (
    <Chip
      type="button"
      $mine={reaction.reactedByMe}
      aria-pressed={reaction.reactedByMe}
      aria-label={`${reaction.label} ${reaction.count}`}
      disabled={disabled}
      onClick={onToggle}
      {...handlers}
    >
      <span aria-hidden>{reaction.emoji}</span>
      {reaction.count}
    </Chip>
  );
}

/** 시안의 웃는 얼굴 + 작은 더하기. 아이콘 세트에 없어 그린다. */
function AddReactionIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
      <circle cx="9" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="6.8" cy="8.6" r="0.9" fill="currentColor" />
      <circle cx="11.2" cy="8.6" r="0.9" fill="currentColor" />
      <path d="M6.4 11.6c.7 1 1.6 1.5 2.6 1.5s1.9-.5 2.6-1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M16 2.5v4M14 4.5h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

const Bar = styled.div`
  /* 고르기 창은 공감 칩 수와 상관없이 줄 왼쪽 끝에 붙여 화면 밖으로 나가지 않게 한다. */
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
`;

const ChipAnchor = styled.div`
  position: relative;
  display: inline-flex;
`;

const Chip = styled.button<{ $mine: boolean }>`
  ${minimumHitArea}

  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: var(--space-7);
  padding: 0 var(--spacing-10px);
  border: 1px solid
    ${({ $mine }) =>
      $mine ? "var(--color-semantic-primary-normal)" : "var(--color-semantic-line-normal-normal)"};
  border-radius: var(--space-4);
  background-color: ${({ $mine }) =>
    $mine ? "var(--color-semantic-inverse-primary)" : "var(--color-semantic-background-normal-normal)"};
  font-family: inherit;
  font-size: var(--typography-label-2-font-size);
  font-weight: 600;
  line-height: var(--typography-label-2-line-height);
  letter-spacing: var(--typography-label-2-letter-spacing);
  color: var(--color-semantic-label-normal);
  cursor: pointer;
  /* 길게 누를 때 iOS 메뉴·글자 선택이 뜨지 않게 한다. */
  -webkit-touch-callout: none;
  user-select: none;
`;

const PickerAnchor = styled.div`
  display: inline-flex;
`;

const AddButton = styled.button`
  ${minimumHitArea}

  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-7);
  height: var(--space-7);
  padding: 0;
  border: none;
  background: none;
  color: var(--color-semantic-label-alternative);
  cursor: pointer;
`;

const Dismiss = styled.div`
  position: fixed;
  inset: 0;
  z-index: 20;
`;

const Picker = styled.div`
  position: absolute;
  top: calc(100% + var(--space-1));
  left: 0;
  z-index: 21;
  display: flex;
  gap: var(--space-1);
  padding: var(--space-1);
  border: 1px solid var(--color-semantic-line-normal-normal);
  border-radius: var(--space-3);
  background-color: var(--color-semantic-background-elevated-normal);
  /* 아래 답글 카드와 섞이지 않게 떠 보이는 그림자를 쓴다. */
  box-shadow: var(--style-semantic-shadow-heavy);
`;

const PickerItem = styled.button<{ $mine: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  min-width: var(--space-14);
  padding: var(--space-2) var(--space-1);
  border: none;
  border-radius: var(--space-2);
  background-color: ${({ $mine }) => ($mine ? "var(--color-semantic-inverse-primary)" : "transparent")};
  font-family: inherit;
  font-size: var(--typography-caption-1-font-size);
  font-weight: 500;
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-normal);
  white-space: nowrap;
  cursor: pointer;
`;

const PickerEmoji = styled.span`
  font-size: var(--typography-heading-2-font-size);
  line-height: var(--typography-heading-2-line-height);
`;

const ReplyButton = styled.button`
  ${minimumHitArea}

  margin-left: var(--space-2);
  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  font-size: var(--typography-label-2-font-size);
  font-weight: 500;
  line-height: var(--typography-label-2-line-height);
  letter-spacing: var(--typography-label-2-letter-spacing);
  color: var(--color-semantic-label-alternative);
  cursor: pointer;
`;
