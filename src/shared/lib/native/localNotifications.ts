import type { PluginListenerHandle } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

import { getNativePlatform, isNativeApp } from "@/shared/lib/native/platform";

/**
 * 서버 FCM을 포그라운드에서 표시하기 위한 로컬 알림 보조 모듈.
 *
 * 알림 발송과 일정 판단은 모두 서버가 담당한다. 이 모듈은 서버에서 이미 도착한
 * 메시지를 Android 포그라운드에서도 배너로 보이게 하고, 탭 딥링크를 처리할 뿐이다.
 */

/**
 * 이전 버전이 기기에 예약한 주간 알림 id.
 *
 * 예약 코드를 삭제하는 것만으로는 이미 등록된 알림이 사라지지 않아 최대 8주 동안
 * 서버 푸시와 중복될 수 있다. 업데이트한 앱을 한 번 열면 이 id들을 찾아 취소한다.
 */
const LEGACY_SCHEDULED_NOTIFICATION_IDS = [
    ...Array.from({ length: 8 }, (_, week) => 1000 + week),
    ...Array.from({ length: 8 }, (_, week) => 2000 + week),
];

/**
 * Android 알림 채널 — 소리와 진동이 켜진 디토 기본 채널.
 *
 * **서버와 같은 값이다.** ditto-server `FcmMessageComposer` 가 앱이 꺼져 있을 때 오는 푸시를
 * 이 채널로 보낸다. 채널이 아직 없는 기기(이 코드가 돌기 전)는 FCM 이 기본 채널("기타")로
 * 떨어뜨리므로, 어느 쪽이 먼저 배포돼도 알림이 사라지지는 않는다.
 *
 * Android 8+ 는 소리·진동이 알림이 아니라 **채널**에 붙고, 한 번 만든 채널은 앱이 설정을 바꿀 수
 * 없다(사용자가 휴대폰 설정에서 바꾼다). 진동·중요도를 다시 정하려면 id 를 새로 만든다.
 * 소리는 비워 두면 시스템 기본 알림음이다.
 */
export const PUSH_CHANNEL_ID = "ditto_default";

/** 같은 id 로 다시 만들어도 Android 가 기존 채널(사용자 설정 포함)을 그대로 둔다. 실패해도 조용히 넘어간다. */
async function ensurePushChannel(): Promise<void> {
    if (getNativePlatform() !== "android") return;
    try {
        await LocalNotifications.createChannel({
            id: PUSH_CHANNEL_ID,
            name: "디토 알림",
            description: "채팅·매칭·알림 센터 알림",
            importance: 3,
            vibration: true,
        });
    } catch (err: unknown) {
        console.error("[localNotifications] 알림 채널 생성 실패:", err);
    }
}

type LocalNotificationOptions = {
    /**
     * 로컬 배너를 탭했을 때. 배너에 실어 둔 원격 푸시 payload(`deepLink`·`notificationId`)를
     * 그대로 넘긴다 — 원격 푸시 탭과 똑같이 읽음 처리·이동하도록 호출부가 처리한다.
     */
    onOpen: (data: unknown) => void;
};

/**
 * 포그라운드 푸시를 로컬 배너로 표시했을 때의 탭 동작을 초기화한다.
 * 웹에서는 아무것도 하지 않는다.
 *
 * 반환값은 리스너 정리 함수다.
 */
export async function initLocalNotifications({
    onOpen,
}: LocalNotificationOptions): Promise<() => void> {
    if (!isNativeApp()) return () => {};

    // 로그인 직후 디바이스 토큰을 등록하기 전에 돈다 — 첫 푸시부터 이 채널로 받는다.
    await ensurePushChannel();

    const handles: PluginListenerHandle[] = [];

    handles.push(
        await LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
            onOpen(action.notification.extra);
        }),
    );

    return () => {
        handles.forEach((handle) => {
            handle.remove().catch(() => {});
        });
    };
}

/** 이전 버전이 예약한 프론트 자체 알림을 제거한다. */
export async function clearLegacyScheduledNotifications(): Promise<void> {
    if (!isNativeApp()) return;
    try {
        const pending = await LocalNotifications.getPending();
        const legacyIds = new Set(LEGACY_SCHEDULED_NOTIFICATION_IDS);
        const toCancel = pending.notifications.filter(({ id }) => legacyIds.has(id));
        if (toCancel.length > 0) {
            await LocalNotifications.cancel({ notifications: toCancel.map(({ id }) => ({ id })) });
        }
    } catch (err: unknown) {
        console.error("[localNotifications] 이전 예약 정리 실패:", err);
    }
}

/**
 * 앱이 떠 있는 동안 도착한 원격 푸시를 눈에 보이게 띄운다.
 *
 * FCM 은 포그라운드 메시지를 **OS 가 대신 그려 주지 않는다.** 안드로이드에서는 앱을 켜 둔 채
 * 채팅 메시지를 받으면 아무것도 뜨지 않았다(2026-09-15 QA "채팅 알림이 안 감"). 받은 내용을
 * 그대로 로컬 알림으로 그려 두 플랫폼을 같게 만든다.
 *
 * iOS 는 `presentationOptions`(capacitor.config.ts)로 OS 배너를 켤 수 있지만 켜지 않는다 —
 * 켜면 이 배너와 합쳐 같은 알림이 두 번 뜬다(2026-09-27).
 *
 * 이전 버전의 예약 알림 id와 겹치지 않게 3000번대를 쓴다.
 */
const FOREGROUND_ID_BASE = 3000;
const FOREGROUND_ID_SPAN = 100;
let foregroundCounter = 0;

/**
 * 지금 떠 있을 수 있는 포그라운드 배너 id → 그 배너의 딥링크.
 *
 * `clearForegroundNotifications` 가 같은 채팅방 배너를 골라 지우는 데 쓴다. iOS 는
 * delivered 목록에 `extra` 를 돌려주지만 Android 는 돌려주지 않아 직접 기억한다.
 * id 가 100개 단위로 돌기 때문에 크기가 그 이상 자라지 않는다.
 */
const foregroundDeepLinks = new Map<number, string>();

export async function showForegroundNotification({
    title,
    body,
    deepLink,
    notificationId,
}: {
    title: string;
    body: string;
    deepLink: string | null;
    /** 탭했을 때 알림 센터 행을 읽음으로 넘기기 위해 싣는다. */
    notificationId: number | null;
}): Promise<void> {
    if (!isNativeApp()) return;

    const id = FOREGROUND_ID_BASE + (foregroundCounter++ % FOREGROUND_ID_SPAN);
    // id 를 재사용하면 이전 배너의 딥링크가 남지 않게 덮어쓰거나 지운다.
    if (deepLink) foregroundDeepLinks.set(id, deepLink);
    else foregroundDeepLinks.delete(id);

    try {
        // schedule 을 빼면 즉시 발송이다.
        await LocalNotifications.schedule({
            notifications: [
                {
                    id,
                    title,
                    body,
                    /**
                     * Android 플러그인(8.3+)은 이 값이 기본 true 면 즉시 발송이어도 정확한 알람 권한을
                     * 먼저 확인하고, 없으면 **"알람 및 리마인더" 설정 화면을 띄운다.** Android 14+ 는
                     * 새로 설치한 앱에 그 권한을 주지 않으므로, 앱을 켜 둔 채 푸시가 올 때마다 설정
                     * 화면이 열린다. 예약이 없는 알림이라 정확도와 무관하니 끈다. iOS 는 무시한다.
                     */
                    isExactNotification: false,
                    // Android: 소리·진동이 켜진 채널. iOS 는 무시한다.
                    channelId: PUSH_CHANNEL_ID,
                    /**
                     * iOS: 값이 없으면 소리·진동 없이 배너만 뜬다. 앱에 "default" 라는 파일이 없으면
                     * 시스템 기본 알림음을 쓴다. 무음 모드면 햅틱 설정에 따라 진동으로 대신한다. Android 는 채널 소리를 쓴다.
                     */
                    sound: "default",
                    // 없는 값은 싣지 않는다 — 네이티브 브리지로 null 을 넘길 이유가 없다.
                    extra: {
                        ...(deepLink ? { deepLink } : {}),
                        ...(notificationId !== null ? { notificationId } : {}),
                    },
                },
            ],
        });
    } catch (err: unknown) {
        // 알림이 안 떠도 화면은 이미 PUSH_RECEIVED_EVENT 로 갱신된다 — 조용히 넘어간다.
        console.error("[localNotifications] 포그라운드 알림 표시 실패:", err);
    }
}

/**
 * 알림 센터에 남은 포그라운드 배너 중 `matches` 가 참인 딥링크의 것을 지운다.
 *
 * iOS 는 delivered 목록의 `extra.deepLink` 도 함께 본다 — 앱이 재시작돼 위 기억이
 * 비었어도 지난 실행에서 띄운 배너를 찾을 수 있다. 실패해도 조용히 넘어간다.
 */
export async function clearForegroundNotifications(
    matches: (deepLink: string) => boolean,
): Promise<void> {
    if (!isNativeApp()) return;

    const ids = new Set<number>();
    foregroundDeepLinks.forEach((deepLink, id) => {
        if (matches(deepLink)) ids.add(id);
    });

    try {
        const { notifications } = await LocalNotifications.getDeliveredNotifications();
        notifications.forEach(({ id, extra }) => {
            const deepLink: unknown = extra?.deepLink;
            if (typeof deepLink === "string" && matches(deepLink)) ids.add(id);
        });
    } catch (err: unknown) {
        console.error("[localNotifications] 표시된 알림 조회 실패:", err);
    }

    if (ids.size === 0) return;
    ids.forEach((id) => foregroundDeepLinks.delete(id));
    try {
        await LocalNotifications.removeDeliveredNotificationsById({ ids: [...ids] });
    } catch (err: unknown) {
        console.error("[localNotifications] 포그라운드 알림 정리 실패:", err);
    }
}
