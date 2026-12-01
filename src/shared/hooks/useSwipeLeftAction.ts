"use client";

import { useCallback, useRef, useState } from "react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";

import { hasMovedBeyondSlop } from "@/shared/lib/gestureSlop";

/** 이만큼 밀고 놓으면 동작한다. */
export const SWIPE_THRESHOLD_PX = 60;
/** 아무리 밀어도 이 이상은 움직이지 않는다. 문턱을 넘은 뒤에는 절반만 따라온다. */
export const SWIPE_MAX_PX = 80;

export type SwipeDirection = "undecided" | "left" | "other";

/** 왼쪽으로 더 많이 움직였을 때만 밀기로 본다. 오른쪽은 iOS 뒤로 가기 제스처와 겹쳐 쓰지 않는다. */
export function decideSwipeDirection(dx: number, dy: number): SwipeDirection {
  if (!hasMovedBeyondSlop(dx, dy)) return "undecided";
  return dx < 0 && Math.abs(dx) > Math.abs(dy) ? "left" : "other";
}

/** startAt 부터 문턱까지 얼마나 왔는지(0~1). 문턱을 넘으면 1 이다. */
export function swipeProgress(offset: number, startAt = 0): number {
  return Math.min(1, Math.max(0, (offset - startAt) / (SWIPE_THRESHOLD_PX - startAt)));
}

/** 손가락이 왼쪽으로 간 거리 → 줄이 실제로 움직일 거리. */
export function swipeOffset(leftDistance: number): number {
  if (leftDistance <= 0) return 0;
  if (leftDistance <= SWIPE_THRESHOLD_PX) return leftDistance;
  return Math.min(SWIPE_MAX_PX, SWIPE_THRESHOLD_PX + (leftDistance - SWIPE_THRESHOLD_PX) / 2);
}

type SwipeBindings = {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (event: PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: MouseEvent) => void;
  style: CSSProperties | undefined;
  "data-swiping": true | undefined;
};

type UseSwipeLeftActionResult = {
  /** 지금 왼쪽으로 밀린 거리(px). */
  offset: number;
  bind: SwipeBindings;
  /** 지금 손가락을 무시하고 제자리로 돌린다. 길게 누르기가 먼저 동작했을 때 부른다. */
  cancel: () => void;
};

/**
 * 요소를 왼쪽으로 밀었다 놓으면 onAction 을 부른다. 세로로 먼저 움직이면 손을 떼고 스크롤에 맡긴다.
 * 요소에는 `touch-action: pan-y` 를 걸어야 브라우저가 세로 스크롤만 가져간다. 처음 닿은 손가락 하나만
 * 따라가고, 밀기 뒤에 따라오는 click 은 삼켜서 그 아래 사진 뷰어나 버튼이 같이 눌리지 않게 한다.
 * onAction 이 없으면 아무것도 하지 않는다.
 */
export function useSwipeLeftAction(
  onAction: (() => void) | undefined,
  onSwipeStart?: () => void,
): UseSwipeLeftActionResult {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const pointerIdRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const directionRef = useRef<SwipeDirection>("undecided");
  const offsetRef = useRef(0);
  const swallowClickRef = useRef(false);

  const cancel = useCallback(() => {
    pointerIdRef.current = null;
    startRef.current = null;
    directionRef.current = "undecided";
    offsetRef.current = 0;
    setOffset(0);
    setDragging(false);
  }, []);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== null) return;
      swallowClickRef.current = false;
      if (!onAction || !event.isPrimary || event.button !== 0) return;
      pointerIdRef.current = event.pointerId;
      startRef.current = { x: event.clientX, y: event.clientY };
      directionRef.current = "undecided";
    },
    [onAction],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const start = startRef.current;
      if (!start || event.pointerId !== pointerIdRef.current) return;
      // 마우스는 버튼을 놓은 뒤에도 move 가 온다. 놓친 pointerup 으로 보고 끝낸다.
      if (event.pointerType === "mouse" && event.buttons === 0) {
        cancel();
        return;
      }
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;

      if (directionRef.current === "undecided") {
        directionRef.current = decideSwipeDirection(dx, dy);
        if (directionRef.current === "other") {
          cancel();
          return;
        }
        if (directionRef.current === "undecided") return;
        capturePointer(event);
        setDragging(true);
        onSwipeStart?.();
      }

      offsetRef.current = swipeOffset(-dx);
      setOffset(offsetRef.current);
    },
    [cancel, onSwipeStart],
  );

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerId !== pointerIdRef.current) return;
      if (directionRef.current === "left") {
        swallowClickRef.current = true;
        releasePointer(event);
        if (offsetRef.current >= SWIPE_THRESHOLD_PX) onAction?.();
      }
      cancel();
    },
    [cancel, onAction],
  );

  const cancelTracked = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.pointerId === pointerIdRef.current) cancel();
    },
    [cancel],
  );

  // 터치는 손가락이 닿은 자식 요소가 포인터를 먼저 붙잡는다. 줄이 넘겨받는 순간 그 자식의
  // lostpointercapture 가 줄까지 올라오므로, 줄 자신이 놓쳤을 때만 끝낸다.
  const onLostPointerCapture = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (event.target !== event.currentTarget) return;
      cancelTracked(event);
    },
    [cancelTracked],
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
      onPointerCancel: cancelTracked,
      onLostPointerCapture,
      onClickCapture,
      style: offset > 0 ? { transform: `translateX(${-offset}px)` } : undefined,
      "data-swiping": dragging || undefined,
    },
    cancel,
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
