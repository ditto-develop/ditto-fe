"use client";

import { useCallback, useEffect, useState } from "react";
import { trackEvent } from "@/shared/lib/analytics";
import {
  hideEventPopupUntil,
  isEventPopupHidden,
  markEventPopupPrompted,
  wasEventPopupPrompted,
} from "@/features/event/lib/eventPopupStorage";
import { findActiveEvent } from "@/features/event/model/events";
import type { HomeEvent } from "@/features/event/model/events";

interface EventPopup {
  /** 띄울 이벤트. null 이면 팝업을 띄우지 않는다. */
  event: HomeEvent | null;
  /** 참여 링크를 앱 밖에서 열고, 이벤트가 끝날 때까지 이 기기에서 띄우지 않는다. */
  participate: () => void;
  /** 이벤트가 끝날 때까지 이 기기에서 띄우지 않는다. */
  neverShow: () => void;
  /** 이번 앱 세션에서만 닫는다. 앱을 다시 켜면 또 뜬다. */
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
    // 구글폼 제출 여부는 앱이 알 수 없어 참여 링크를 누른 것을 참여로 본다.
    hideEventPopupUntil(event.id, Date.parse(event.endsAt));
    window.open(event.url, "_blank", "noopener,noreferrer");
    setEvent(null);
  }, [event]);

  const neverShow = useCallback(() => {
    if (!event) return;
    trackEvent("event_popup_click", { event_id: event.id, action: "never_show" });
    hideEventPopupUntil(event.id, Date.parse(event.endsAt));
    setEvent(null);
  }, [event]);

  const close = useCallback(() => {
    if (!event) return;
    trackEvent("event_popup_click", { event_id: event.id, action: "close" });
    setEvent(null);
  }, [event]);

  return { event, participate, neverShow, close };
}
