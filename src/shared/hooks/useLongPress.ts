"use client";

import { useCallback, useEffect, useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

import { hasMovedBeyondSlop } from "@/shared/lib/gestureSlop";

/** 이만큼 누르고 있으면 길게 누른 것으로 본다. */
const LONG_PRESS_DELAY_MS = 500;

export type LongPressHandlers = {
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onContextMenu: (event: MouseEvent) => void;
  onClickCapture: (event: MouseEvent) => void;
};

/**
 * 길게 누르거나(터치·마우스) 우클릭하면 onLongPress 를 부른다. 손가락이 움직이거나 스크롤이 시작돼
 * pointercancel 이 오면 취소한다. 길게 누른 뒤 손을 떼며 생기는 click 은 삼켜서 그 아래 버튼이 같이
 * 눌리지 않게 한다. 안드로이드 웹뷰는 길게 누르면 contextmenu 도 보내는데, 이미 불렀으면 다시 부르지 않는다.
 * onLongPress 가 없으면 아무것도 하지 않는다.
 */
export function useLongPress(onLongPress: (() => void) | undefined): {
  handlers: LongPressHandlers;
  /** 기다리던 길게 누르기를 취소한다. 밀기가 시작될 때 부른다. */
  cancel: () => void;
} {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const firedRef = useRef(false);

  const cancel = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    startRef.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      if (!onLongPress || event.button !== 0) return;
      cancel();
      firedRef.current = false;
      startRef.current = { x: event.clientX, y: event.clientY };
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        firedRef.current = true;
        onLongPress();
      }, LONG_PRESS_DELAY_MS);
    },
    [cancel, onLongPress],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent) => {
      const start = startRef.current;
      if (!start) return;
      if (hasMovedBeyondSlop(event.clientX - start.x, event.clientY - start.y)) cancel();
    },
    [cancel],
  );

  const onContextMenu = useCallback(
    (event: MouseEvent) => {
      if (!onLongPress) return;
      event.preventDefault();
      if (firedRef.current) return;
      cancel();
      firedRef.current = true;
      onLongPress();
    },
    [cancel, onLongPress],
  );

  const onClickCapture = useCallback((event: MouseEvent) => {
    if (!firedRef.current) return;
    firedRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu,
      onClickCapture,
    },
    cancel,
  };
}
