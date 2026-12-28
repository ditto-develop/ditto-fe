"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  deleteAllNotifications,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/features/notification/api/notificationApi";
import { isToday } from "@/features/notification/lib/notificationTime";
import { isUnread } from "@/features/notification/model/notificationMeta";
import type {
  NotificationCategory,
  NotificationFilter,
  NotificationItem,
  NotificationSection,
} from "@/features/notification/model/types";
import { useOnAppResume } from "@/shared/lib/hooks/useOnAppResume";
import { syncUnreadBadges } from "@/shared/lib/native/appBadge";
import { PUSH_RECEIVED_EVENT } from "@/shared/lib/native/pushNotifications";
import { parseServerDateTime } from "@/shared/lib/serverDateTime";

/**
 * 자동으로 이어 받을 최대 페이지 수.
 * 목록은 최근 30일 창이고 한 페이지가 100건이라 실제로는 대부분 1회로 끝난다.
 * Figma에 '더 보기' 어피어런스가 없어 커서를 UI로 노출하지 않고 여기서 소진한다.
 */
const MAX_PAGES = 3;

type UseNotificationsResult = {
  sections: NotificationSection[];
  /**
   * 목록을 받아온 시각. 구간 분류와 상대 시간 표기가 같은 기준을 쓰도록
   * 렌더마다 새로 읽지 않고 이 값을 공유한다.
   */
  now: number;
  filter: NotificationFilter;
  setFilter: (filter: NotificationFilter) => void;
  loading: boolean;
  error: boolean;
  /** 이번에 화면을 열고 처음 본 알림인지. 줄에 점을 찍는다. */
  isNew: (item: NotificationItem) => boolean;
  isEmpty: boolean;
  markRead: (id: number) => void;
  /** 알림 한 건을 지운다. 서버에 기록돼 다른 기기에서도 빠진다. */
  hide: (id: number) => void;
  /** 지금 탭의 알림을 모두 지운다. 다른 탭의 알림은 건드리지 않는다. */
  hideAll: () => void;
  /** '전체 지우기'를 누를 수 있는 상태인지. */
  canHideAll: boolean;
};

function toSections(items: NotificationItem[], now: number): NotificationSection[] {
  const today = items.filter((item) => isToday(item.createdAt, now));
  const earlier = items.filter((item) => !isToday(item.createdAt, now));

  return [
    { key: "TODAY" as const, label: "오늘", items: today },
    { key: "EARLIER" as const, label: "지난 소식", items: earlier },
  ].filter((section) => section.items.length > 0);
}

function toTimestamp(value: string): number {
  return parseServerDateTime(value)?.getTime() ?? 0;
}

/**
 * 받은 목록의 가장 최근 알림까지만 읽음으로 넘긴다. 목록을 받은 뒤 온 알림은 아직 못 봤으므로 안 읽음으로 둔다.
 * 실패하면 배지가 그대로 남고, 다음에 화면을 열 때 다시 시도한다.
 */
function markAllRead(items: NotificationItem[]): void {
  if (items.length === 0) return;
  void markAllNotificationsRead(Math.max(...items.map(({ id }) => id)))
    .then(() => syncUnreadBadges())
    .catch(() => undefined);
}

/** 서버는 커서 페이지로 준다. nextCursor가 없어질 때까지(최대 MAX_PAGES) 모아 온다. */
async function loadAllPages(category?: NotificationCategory): Promise<NotificationItem[]> {
  const collected: NotificationItem[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { notifications, nextCursor } = await getNotifications({ category, cursor });
    collected.push(...notifications);
    if (!nextCursor) break;
    cursor = nextCursor;
  }

  return collected;
}

export function useNotifications(): UseNotificationsResult {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [now, setNow] = useState(0);
  const [filter, setFilter] = useState<NotificationFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  /**
   * 받았을 때 안 읽음이던 알림 id. 전체 목록을 열면 서버에서는 바로 모두 읽음이 되므로, 칩을 바꿔
   * 다시 받아도 무엇이 새 알림인지 알 수 있게 화면을 떠날 때까지 따로 들고 있는다.
   */
  const [newIds, setNewIds] = useState<ReadonlySet<number>>(() => new Set());
  /**
   * 목록을 다시 읽어야 할 때 올리는 값.
   *
   * 앱이 떠 있는 동안 푸시가 오면 OS가 배너를 안 띄울 수 있어(BE 위키
   * Frontend-Push-Guide §앱 구현 노트), 열려 있는 알림 센터가 스스로 최신을 받아야 한다.
   */
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((previous) => previous + 1), []);
  /** 지금 목록이 어느 칩의 것인지. 같은 칩을 다시 읽을 때는 보던 목록을 그대로 둔다. */
  const loadedFilterRef = useRef<NotificationFilter | null>(null);

  /** 지우기에 실패하면 화면의 목록이 서버와 다르다. 처음 여는 것처럼 다시 받는다. */
  const restoreFromServer = useCallback(() => {
    loadedFilterRef.current = null;
    reload();
  }, [reload]);

  // 웹에서는 이 이벤트가 발생하지 않는다(푸시 진입점 전체가 네이티브로 막혀 있다).
  useEffect(() => {
    window.addEventListener(PUSH_RECEIVED_EVENT, reload);
    return () => window.removeEventListener(PUSH_RECEIVED_EVENT, reload);
  }, [reload]);

  // 앱을 내려 둔 사이 온 알림은 위 이벤트가 뜨지 않는다. 안 읽으면 배지만 오르고 목록은 옛것이다.
  useOnAppResume(reload);

  // 필터는 서버 파라미터다(category). 탭이 바뀌면 그 카테고리만 다시 받아 온다.
  useEffect(() => {
    let active = true;
    setLoading(loadedFilterRef.current !== filter);
    setError(false);

    loadAllPages(filter === "ALL" ? undefined : filter)
      .then((data) => {
        if (!active) return;
        loadedFilterRef.current = filter;
        setItems(data);
        setNow(Date.now());
        setNewIds((previous) => new Set([...previous, ...data.filter(isUnread).map(({ id }) => id)]));
        // 전체 목록을 봤으니 모두 읽음으로 넘긴다. 다른 칩은 못 본 알림이 있을 수 있어 넘기지 않는다.
        if (filter === "ALL") markAllRead(data);
      })
      .catch(() => {
        // 보던 목록을 다시 받다가 실패했으면 그 목록을 그대로 둔다.
        if (active && loadedFilterRef.current !== filter) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filter, reloadKey]);

  const visibleItems = useMemo(
    () => [...items].sort((left, right) => toTimestamp(right.createdAt) - toTimestamp(left.createdAt)),
    [items],
  );

  const sections = useMemo(() => toSections(visibleItems, now), [visibleItems, now]);

  const markRead = useCallback((id: number) => {
    setNewIds((previous) => new Set([...previous].filter((newId) => newId !== id)));
    // 읽음 표시는 화면 이동을 막을 만한 작업이 아니므로 실패해도 조용히 넘어간다.
    // 배지는 서버에 반영된 뒤에 맞춘다.
    void markNotificationRead(id)
      .then(() => syncUnreadBadges())
      .catch(() => undefined);
  }, []);

  /**
   * 지우기는 서버에 기록한다. 예전에는 기기 저장소에 알림 id 만 적어 두고 목록에서 뺐는데,
   * DB 를 초기화해 id 가 다시 1부터 매겨지자 새 알림이 예전에 지운 id 와 겹쳐 보이지 않았다(2026-10-27).
   *
   * 화면에서는 먼저 빼고(낙관적), 실패하면 다시 읽어 서버 상태로 되돌린다. 서버는 지운 알림을
   * 미읽음 수에서도 빼므로 배지를 다시 맞춘다.
   */
  const hide = useCallback((id: number) => {
    setItems((previous) => previous.filter((item) => item.id !== id));
    void deleteNotification(id)
      .then(() => syncUnreadBadges())
      .catch(restoreFromServer);
  }, [restoreFromServer]);

  const hideAll = useCallback(() => {
    if (visibleItems.length === 0) return;
    setItems([]);
    void deleteAllNotifications(filter === "ALL" ? undefined : filter)
      .then(() => syncUnreadBadges())
      .catch(restoreFromServer);
  }, [filter, restoreFromServer, visibleItems]);

  return {
    sections,
    now,
    filter,
    setFilter,
    loading,
    error,
    isNew: (item) => newIds.has(item.id),
    isEmpty: !loading && visibleItems.length === 0,
    markRead,
    hide,
    hideAll,
    canHideAll: visibleItems.length > 0,
  };
}
