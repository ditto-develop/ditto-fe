"use client";

import { useEffect, useRef } from "react";

import { useLongPress } from "@/shared/hooks/useLongPress";
import { useSwipeLeftAction } from "@/shared/hooks/useSwipeLeftAction";

/**
 * 말풍선 하나의 길게 누르기(메뉴)와 왼쪽 밀기(답장). 둘은 서로를 배제한다. 밀기가 시작되면
 * 기다리던 길게 누르기를 취소하고, 길게 누르기가 먼저 동작하면 그 손가락의 밀기는 무시한다.
 */
export function useMessageGestures(
  onLongPress: (() => void) | undefined,
  onSwipeReply: (() => void) | undefined,
) {
  const cancelSwipeRef = useRef<() => void>(() => undefined);
  const longPress = useLongPress(
    onLongPress &&
      (() => {
        cancelSwipeRef.current();
        onLongPress();
      }),
  );
  const swipe = useSwipeLeftAction(onSwipeReply, longPress.cancel);

  useEffect(() => {
    cancelSwipeRef.current = swipe.cancel;
  }, [swipe.cancel]);

  return { longPressHandlers: longPress.handlers, swipe };
}
