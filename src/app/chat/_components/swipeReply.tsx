"use client";

import { Reply } from "lucide-react";
import styled, { css } from "styled-components";

import { swipeProgress } from "@/shared/hooks/useSwipeLeftAction";

/** 왼쪽으로 밀어 답장하는 말풍선 줄. 세로 스크롤은 브라우저에 맡기고, 놓으면 제자리로 돌아간다. */
export const swipeableRow = css`
  touch-action: pan-y;
  transition: transform 0.2s ease-out;

  &[data-swiping] {
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

/**
 * 밀린 만큼 줄의 원래 오른쪽 끝에 남아 보이는 답장 아이콘. 줄과 함께 밀리지 않도록 같은 거리만큼
 * 되돌려 놓고, 문턱에 가까워질수록 또렷해진다.
 */
export function SwipeReplyIcon({ offset }: { offset: number }) {
  if (offset <= 0) return null;
  const progress = swipeProgress(offset);
  return (
    <IconCircle
      aria-hidden="true"
      data-cy="swipe-reply-icon"
      style={{
        opacity: progress,
        transform: `translate(${offset}px, -50%) scale(${0.6 + 0.4 * progress})`,
      }}
    >
      <Reply size={18} />
    </IconCircle>
  );
}

const IconCircle = styled.span`
  position: absolute;
  top: 50%;
  right: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: 50%;
  background-color: var(--color-semantic-fill-normal);
  color: var(--color-semantic-label-alternative);
  pointer-events: none;
`;
