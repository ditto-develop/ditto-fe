"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styled from "styled-components";

import { useQuizCommentReactors } from "@/features/quiz-comment/hooks/useQuizCommentReactors";
import type { QuizCommentReactionCount, QuizCommentReactorGroup } from "@/features/quiz-comment/model/types";
import { DEFAULT_AVATAR_URL, toAvatarImageUrl } from "@/shared/lib/avatar";

type QuizCommentReactorsBubbleProps = {
  commentId: number;
  reaction: QuizCommentReactionCount;
  onClose: () => void;
};

/** 말풍선과 화면 가장자리 사이 여백(px). */
const EDGE_GAP = 16;
const TAIL_SIZE = 12;
/** 스크롤 없이 보이는 사람 수. */
const VISIBLE_ROWS = 5;

type Placement = { below: boolean; shiftX: number; tailX: number };

/**
 * 공감 칩을 길게 누르면 칩 옆에 뜨는 말풍선. 그 종류를 누른 사람의 프사·닉네임만 보이고 눌러도 프로필로 가지 않는다.
 * 그 댓글 본문을 가리지 않게 아래에 띄우고, 아래에 자리가 없으면 위로 뒤집는다.
 */
export function QuizCommentReactorsBubble({ commentId, reaction, onClose }: QuizCommentReactorsBubbleProps) {
  const state = useQuizCommentReactors(commentId);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement>({ below: true, shiftX: 0, tailX: 0 });

  // 내용이 바뀌면 높이가 달라져 받아 온 뒤에도 다시 잰다.
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    const anchor = bubble?.parentElement;
    if (!bubble || !anchor) return;
    setPlacement((previous) => measurePlacement(bubble, anchor, previous.below));
  }, [state.status]);

  useEffect(() => {
    // 뒤집기 전 자리로 목록이 스크롤되지 않게 한다.
    bubbleRef.current?.focus({ preventScroll: true });
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const group = state.status === "loaded" ? state.data.find((item) => item.type === reaction.type) : undefined;
  const count = state.status === "loaded" ? (group?.reactors.length ?? 0) : reaction.count;

  return (
    <>
      <Dismiss aria-hidden onClick={onClose} />
      <Bubble
        ref={bubbleRef}
        role="dialog"
        tabIndex={-1}
        aria-label={`${reaction.label} 공감한 사람`}
        data-testid="quiz-comment-reactors"
        $below={placement.below}
        $shiftX={placement.shiftX}
      >
        <Tail $below={placement.below} $x={placement.tailX} />
        <Heading>
          <HeadingEmoji aria-hidden>{reaction.emoji}</HeadingEmoji> {reaction.label} {count}
        </Heading>
        {state.status === "loading" && <Loading $rows={Math.min(reaction.count, VISIBLE_ROWS)}>불러오는 중</Loading>}
        {state.status === "error" && <Message>{state.message}</Message>}
        {state.status === "loaded" && <ReactorList group={group} />}
      </Bubble>
    </>
  );
}

function ReactorList({ group }: { group: QuizCommentReactorGroup | undefined }) {
  // 연 사이에 그 종류 공감이 모두 취소됐을 수 있다.
  if (!group || group.reactors.length === 0) return <Message>아직 공감한 사람이 없어요</Message>;
  return (
    <List>
      {group.reactors.map((reactor, index) => (
        <Row key={index} data-testid="quiz-comment-reactor">
          <Avatar src={toAvatarImageUrl(reactor.profileImageUrl) ?? DEFAULT_AVATAR_URL} alt="" />
          <Name $withdrawn={reactor.nickname === null}>{reactor.nickname ?? "탈퇴한 회원"}</Name>
          {reactor.isMe && <Me>나</Me>}
        </Row>
      ))}
    </List>
  );
}

/** 한번 위로 뜬 말풍선은 내용이 짧아져도 위에 자리가 있으면 그대로 둔다. */
function measurePlacement(bubble: HTMLElement, anchor: HTMLElement, wasBelow: boolean): Placement {
  const anchorRect = anchor.getBoundingClientRect();
  const { width, height } = bubble.getBoundingClientRect();
  const visibleRect = scrollParentOf(anchor)?.getBoundingClientRect();
  const fitsBelow = anchorRect.bottom + height + EDGE_GAP <= (visibleRect?.bottom ?? window.innerHeight);
  const fitsAbove = anchorRect.top - height - EDGE_GAP >= (visibleRect?.top ?? 0);
  const overflowRight = anchorRect.left + width - (window.innerWidth - EDGE_GAP);
  const shiftX = overflowRight > 0 ? -overflowRight : 0;
  return {
    below: (wasBelow && fitsBelow) || !fitsAbove,
    shiftX,
    tailX: anchorRect.width / 2 - TAIL_SIZE / 2 - shiftX,
  };
}

/** 말풍선이 잘리는 기준. 댓글 목록은 화면 전체가 아니라 안쪽 스크롤 영역에서 움직인다. */
function scrollParentOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

const Dismiss = styled.div`
  position: fixed;
  inset: 0;
  z-index: 20;
`;

const Bubble = styled.div<{ $below: boolean; $shiftX: number }>`
  position: absolute;
  ${({ $below }) => ($below ? "top" : "bottom")}: calc(100% + var(--space-3));
  left: ${({ $shiftX }) => $shiftX}px;
  z-index: 21;
  box-sizing: border-box;
  width: max-content;
  min-width: 128px;
  max-width: 220px;
  padding: var(--spacing-10px) var(--space-3) var(--space-1);
  border: 1px solid var(--color-semantic-line-normal-normal);
  border-radius: var(--space-3);
  background-color: var(--color-semantic-background-elevated-normal);
  box-shadow: var(--style-semantic-shadow-heavy);
  cursor: default;
  outline: none;
`;

/* 꼬리는 칩 가운데를 가리킨다. */
const Tail = styled.div<{ $below: boolean; $x: number }>`
  position: absolute;
  ${({ $below }) => ($below ? "top" : "bottom")}: -${TAIL_SIZE / 2 + 1}px;
  left: ${({ $x }) => $x}px;
  width: ${TAIL_SIZE}px;
  height: ${TAIL_SIZE}px;
  border: 1px solid var(--color-semantic-line-normal-normal);
  border-${({ $below }) => ($below ? "bottom" : "top")}-color: transparent;
  border-${({ $below }) => ($below ? "right" : "left")}-color: transparent;
  background-color: var(--color-semantic-background-elevated-normal);
  transform: rotate(45deg);
`;

const Heading = styled.p`
  margin: 0 0 var(--space-2);
  font-size: var(--typography-caption-1-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-1-line-height);
  color: var(--color-semantic-label-alternative);
  white-space: nowrap;
`;

const HeadingEmoji = styled.span`
  font-size: var(--typography-label-2-font-size);
`;

/* 넘치는 사람은 말풍선 안에서 스크롤한다. */
const List = styled.ul`
  max-height: calc(var(--space-7) * ${VISIBLE_ROWS});
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
`;

const Row = styled.li`
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: var(--space-7);
`;

const Avatar = styled.img`
  flex-shrink: 0;
  width: var(--space-5);
  height: var(--space-5);
  border-radius: 50%;
  object-fit: cover;
  background-color: var(--color-semantic-fill-normal);
`;

const Name = styled.span<{ $withdrawn: boolean }>`
  overflow: hidden;
  font-size: var(--typography-label-2-font-size);
  font-weight: ${({ $withdrawn }) => ($withdrawn ? 500 : 600)};
  line-height: var(--typography-label-2-line-height);
  color: ${({ $withdrawn }) =>
    $withdrawn ? "var(--color-semantic-label-alternative)" : "var(--color-semantic-label-normal)"};
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Me = styled.span`
  flex-shrink: 0;
  padding: 0 var(--space-1);
  border-radius: var(--space-1);
  background-color: var(--color-semantic-fill-normal);
  font-size: var(--typography-caption-2-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-2-line-height);
  color: var(--color-semantic-label-alternative);
`;

const Message = styled.p`
  margin: var(--space-1) 0;
  font-size: var(--typography-caption-1-font-size);
  line-height: var(--typography-caption-1-line-height);
  color: var(--color-semantic-label-alternative);
  white-space: nowrap;
`;

/* 받아 온 뒤 말풍선이 반대쪽으로 옮겨 가지 않게 목록 자리를 미리 잡는다. */
const Loading = styled(Message)<{ $rows: number }>`
  min-height: calc(var(--space-7) * ${({ $rows }) => $rows});
  margin: 0;
`;
