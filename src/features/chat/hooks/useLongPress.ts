"use client";

import { useCallback, useEffect, useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

/** 이만큼 누르고 있으면 길게 누른 것으로 본다. */
const LONG_PRESS_DELAY_MS = 500;
/** 누른 채 이만큼 움직이면 스크롤로 보고 취소한다. */
const MOVE_TOLERANCE_PX = 10;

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
 * 말풍선을 길게 누르면(터치·마우스) 또는 우클릭하면 onLongPress 를 부른다.
 *
 * - 스크롤이 시작되면 브라우저가 pointercancel 을 보내고, 그 전에 손가락이 움직여도 취소한다.
 * - 길게 누른 뒤 손을 떼며 생기는 click 은 삼킨다. 사진 뷰어나 인용 이동이 함께 열리면 안 된다.
 * - 안드로이드 웹뷰는 길게 누르면 contextmenu 도 보낸다. 이미 열었으면 두 번 열지 않는다.
 *
 * onLongPress 가 없으면 아무것도 하지 않는 핸들러를 돌려준다.
 */
export function useLongPress(onLongPress: (() => void) | undefined): LongPressHandlers {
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
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > MOVE_TOLERANCE_PX) cancel();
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
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu,
    onClickCapture,
  };
}
