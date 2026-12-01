"use client";

import { Reply } from "lucide-react";
import styled, { css } from "styled-components";

import { SWIPE_THRESHOLD_PX, swipeProgress } from "@/shared/hooks/useSwipeLeftAction";

/** 아이콘 지름(--space-8, 32px)에 4px 간격. 줄이 이만큼 비켜서야 아이콘이 말풍선과 겹치지 않는다. */
const ICON_CLEARANCE_PX = 36;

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
 * 되돌려 놓는다. 말풍선이 비켜선 뒤부터 또렷해지고, 문턱을 넘으면(놓으면 답장) 진한 색으로 바뀐다.
 */
export function SwipeReplyIcon({ offset }: { offset: number }) {
  if (offset <= ICON_CLEARANCE_PX) return null;
  const progress = swipeProgress(offset, ICON_CLEARANCE_PX);
  return (
    <IconCircle
      aria-hidden="true"
      data-cy="swipe-reply-icon"
      data-ready={offset >= SWIPE_THRESHOLD_PX || undefined}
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

  &[data-ready] {
    background-color: var(--color-semantic-fill-strong);
    color: var(--color-semantic-label-normal);
  }
`;
