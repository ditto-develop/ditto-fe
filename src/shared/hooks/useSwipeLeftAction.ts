"use client";

import { useCallback, useRef, useState } from "react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";

/** 이만큼 움직인 뒤에 방향을 정한다. useLongPress 의 이동 허용치와 같아 밀기가 시작되면 길게 누르기는 취소된다. */
export const SWIPE_SLOP_PX = 10;
/** 이만큼 밀고 놓으면 동작한다. */
export const SWIPE_THRESHOLD_PX = 60;
/** 아무리 밀어도 이 이상은 움직이지 않는다. 문턱을 넘은 뒤에는 절반만 따라온다. */
export const SWIPE_MAX_PX = 80;

export type SwipeDirection = "undecided" | "left" | "other";

/** 왼쪽으로 더 많이 움직였을 때만 밀기로 본다. 오른쪽은 iOS 뒤로 가기 제스처와 겹쳐 쓰지 않는다. */
export function decideSwipeDirection(dx: number, dy: number): SwipeDirection {
  if (Math.abs(dx) < SWIPE_SLOP_PX && Math.abs(dy) < SWIPE_SLOP_PX) return "undecided";
  return dx < 0 && Math.abs(dx) > Math.abs(dy) ? "left" : "other";
}

/** 손가락이 왼쪽으로 간 거리 → 줄이 실제로 움직일 거리. */
export function swipeOffset(leftDistance: number): number {
  if (leftDistance <= 0) return 0;
  if (leftDistance <= SWIPE_THRESHOLD_PX) return leftDistance;
  return Math.min(SWIPE_MAX_PX, SWIPE_THRESHOLD_PX + (leftDistance - SWIPE_THRESHOLD_PX) / 2);
}

/** 문턱까지 얼마나 왔는지(0~1). 아이콘을 서서히 보이는 데 쓴다. */
export function swipeProgress(offset: number): number {
  return Math.min(1, Math.max(0, offset / SWIPE_THRESHOLD_PX));
}

type SwipeBindings = {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onClickCapture: (event: MouseEvent) => void;
  style: CSSProperties | undefined;
  "data-swiping": true | undefined;
};

type UseSwipeLeftActionResult = {
  /** 지금 왼쪽으로 밀린 거리(px). */
  offset: number;
  bind: SwipeBindings;
};

/**
 * 요소를 왼쪽으로 밀었다 놓으면 onAction 을 부른다. 세로로 먼저 움직이면 손을 떼고 스크롤에 맡긴다.
 * 요소에는 `touch-action: pan-y` 를 걸어야 브라우저가 세로 스크롤만 가져간다.
 * 밀기 뒤에 따라오는 click 은 삼켜서 그 아래 사진 뷰어나 버튼이 같이 눌리지 않게 한다.
 * onAction 이 없으면 아무것도 하지 않는다.
 */
export function useSwipeLeftAction(onAction: (() => void) | undefined): UseSwipeLeftActionResult {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const directionRef = useRef<SwipeDirection>("undecided");
  const offsetRef = useRef(0);
  const swallowClickRef = useRef(false);

  const reset = useCallback(() => {
    startRef.current = null;
    directionRef.current = "undecided";
    offsetRef.current = 0;
    setOffset(0);
    setDragging(false);
  }, []);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      swallowClickRef.current = false;
      if (!onAction || event.button !== 0) return;
      startRef.current = { x: event.clientX, y: event.clientY };
      directionRef.current = "undecided";
    },
    [onAction],
  );

  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    const start = startRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;

    if (directionRef.current === "undecided") {
      directionRef.current = decideSwipeDirection(dx, dy);
      if (directionRef.current === "other") {
        startRef.current = null;
        return;
      }
      if (directionRef.current === "undecided") return;
      capturePointer(event);
      setDragging(true);
    }

    offsetRef.current = swipeOffset(-dx);
    setOffset(offsetRef.current);
  }, []);

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (directionRef.current === "left") {
        swallowClickRef.current = true;
        releasePointer(event);
        if (offsetRef.current >= SWIPE_THRESHOLD_PX) onAction?.();
      }
      reset();
    },
    [onAction, reset],
  );

  const onClickCapture = useCallback((event: MouseEvent) => {
    if (!swallowClickRef.current) return;
    swallowClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return {
    offset,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: reset,
      onClickCapture,
      style: offset > 0 ? { transform: `translateX(${-offset}px)` } : undefined,
      "data-swiping": dragging || undefined,
    },
  };
}

/** 손가락이 줄 밖으로 나가도 이어서 받도록 붙잡는다. 이미 끝난 포인터면 브라우저가 던지므로 무시한다. */
function capturePointer(event: PointerEvent<HTMLElement>): void {
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // 붙잡지 못해도 같은 요소 위의 이동은 계속 받는다.
  }
}

function releasePointer(event: PointerEvent<HTMLElement>): void {
  try {
    event.currentTarget.releasePointerCapture(event.pointerId);
  } catch {
    // 이미 풀린 포인터다.
  }
}
