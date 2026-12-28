"use client";

import { useEffect, useSyncExternalStore } from "react";

import {
  getNotificationUnreadCount,
  subscribeNotificationUnread,
} from "@/features/notification/lib/notificationUnreadStore";
import { useOnAppResume } from "@/shared/lib/hooks/useOnAppResume";
import { syncUnreadBadges } from "@/shared/lib/native/appBadge";
import { PUSH_RECEIVED_EVENT } from "@/shared/lib/native/pushNotifications";

const refresh = () => void syncUnreadBadges();

/**
 * 홈 헤더 벨의 안 읽은 알림 수. 알림 센터를 열면 모두 읽음이 되어 0 이 된다(useNotifications).
 *
 * 홈은 폴링하지 않으므로(MainSection 주석) 진입·앱 복귀·포그라운드 푸시 때만 다시 센다.
 */
export function useNotificationUnreadCount(): number {
  // 정적 내보내기 HTML 에는 셀 값이 없어 0 이다.
  const count = useSyncExternalStore(
    subscribeNotificationUnread,
    getNotificationUnreadCount,
    () => 0,
  );

  useEffect(refresh, []);

  useOnAppResume(refresh);

  // 웹에서는 이 이벤트가 발생하지 않는다(푸시 진입점 전체가 네이티브로 막혀 있다).
  useEffect(() => {
    window.addEventListener(PUSH_RECEIVED_EVENT, refresh);
    return () => window.removeEventListener(PUSH_RECEIVED_EVENT, refresh);
  }, []);

  return count;
}
