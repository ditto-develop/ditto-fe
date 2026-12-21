"use client";

import { useCallback, useEffect, useState } from "react";
import { trackEvent } from "@/shared/lib/analytics";
import {
  hideEventPopupForDay,
  isEventPopupHidden,
  markEventPopupPrompted,
  wasEventPopupPrompted,
} from "@/features/event/lib/eventPopupStorage";
import { findActiveEvent } from "@/features/event/model/events";
import type { HomeEvent } from "@/features/event/model/events";

interface EventPopup {
  /** 띄울 이벤트. null 이면 팝업을 띄우지 않는다. */
  event: HomeEvent | null;
  /** 참여 링크를 앱 밖에서 열고 팝업을 닫는다. */
  participate: () => void;
  /** 24시간 동안 이 기기에서 띄우지 않는다. */
  hideForDay: () => void;
  /** 이번 앱 세션에서만 닫는다. */
  close: () => void;
}

/**
 * 홈 첫 진입 때 진행 중인 이벤트를 팝업으로 알린다.
 *
 * `ready` 가 true 가 된 뒤에만 띄운다 — 홈의 다른 안내 모달(미평가 유도)이 먼저 끝나야 두 모달이 겹치지
 * 않는다. 띄운 순간 세션 기록을 남기므로, 사용자가 어떻게 닫든 이번 세션에는 다시 뜨지 않는다.
 */
export function useEventPopup(ready: boolean): EventPopup {
  const [event, setEvent] = useState<HomeEvent | null>(null);

  useEffect(() => {
    if (!ready || wasEventPopupPrompted()) return;
    const now = Date.now();
    const active = findActiveEvent(now);
    if (!active || isEventPopupHidden(active.id, now)) return;
    markEventPopupPrompted();
    setEvent(active);
    trackEvent("event_popup_view", { event_id: active.id });
  }, [ready]);

  const participate = useCallback(() => {
    if (!event) return;
    trackEvent("event_popup_click", { event_id: event.id, action: "participate" });
    window.open(event.url, "_blank", "noopener,noreferrer");
    setEvent(null);
  }, [event]);

  const hideForDay = useCallback(() => {
    if (!event) return;
    trackEvent("event_popup_click", { event_id: event.id, action: "hide_day" });
    hideEventPopupForDay(event.id, Date.now());
    setEvent(null);
  }, [event]);

  const close = useCallback(() => {
    if (!event) return;
    trackEvent("event_popup_click", { event_id: event.id, action: "close" });
    setEvent(null);
  }, [event]);

  return { event, participate, hideForDay, close };
}
