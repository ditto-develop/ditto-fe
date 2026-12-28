import { Capacitor } from "@capacitor/core";

import { getUnreadNotificationCount } from "@/features/notification/api/notificationApi";
import { setNotificationUnreadCount } from "@/features/notification/lib/notificationUnreadStore";
import { getNativePlatform } from "@/shared/lib/native/platform";

/**
 * 안 읽은 알림 수 배지 — 홈 벨과 iOS 앱 아이콘.
 *
 * 둘을 따로 조회하면 서로 다른 숫자가 보인다. 그래서 한 번 조회해 둘에 같이 넣는다.
 * 벨은 플랫폼을 가리지 않고, 아래 내용은 모두 앱 아이콘 이야기다.
 *
 * 숫자를 **올리는** 쪽은 BE 다 — 푸시 payload 의 `badge` 값을 iOS 가 그대로 박는다.
 * 그런데 앱 안에서 알림을 읽어도 그 숫자를 **내리는** 쪽이 없어서, 다음 푸시가 올 때까지
 * 아이콘에 남아 있었다(2026-10-07). 여기서 알림 센터 미읽음 수(`unread-count`)로 다시 맞춘다.
 * BE 의 payload 배지도 같은 기준(최근 30일 미읽음)이라 둘이 어긋나지 않는다.
 *
 * - 아이콘은 iOS 만 맞춘다. 안드로이드 런처 배지는 알림창에 남은 알림 수를 따라가서 이 숫자와
 *   의미가 다르다.
 * - 원격 URL 로드라 **배지 플러그인이 없는 옛 앱 빌드(1.0 (6) 이하)에서도 이 코드가 돈다.**
 *   `isPluginAvailable` 로 막지 않으면 호출마다 "not implemented" 로 실패한다.
 * - 플러그인은 정적 import 하지 않는다 — 웹 방문자 전원이 그 청크를 내게 된다
 *   (pushNotifications.ts 의 `loadMessaging` 과 같은 이유).
 */

const PLUGIN_NAME = "Badge";

function canUseBadge(): boolean {
    return getNativePlatform() === "ios" && Capacitor.isPluginAvailable(PLUGIN_NAME);
}

async function loadBadge() {
    // 플러그인 Proxy 를 그대로 반환하면 Promise 가 가상의 then() 을 호출해 멈춘다.
    return import("@capawesome/capacitor-badge");
}

/**
 * 알림 권한이 이미 허용된 상태인가.
 *
 * ⚠️ 플러그인의 `set()` 은 매번 `requestAuthorization(.badge)` 를 부른다. 권한을 아직 묻지
 * 않은 상태(prompt)에서 부르면 **배지만 달라는** 시스템 권한 창이 먼저 떠 버리고, iOS 는
 * 권한을 한 번만 묻기 때문에 FCM 의 알림·소리 권한은 다시 물을 수 없게 된다.
 * 권한 요청은 `initPushNotifications` 한 곳만 하고, 여기서는 허용된 뒤에만 숫자를 바꾼다.
 */
async function isBadgeGranted(): Promise<boolean> {
    const { Badge } = await loadBadge();
    const { display } = await Badge.checkPermissions();
    return display === "granted";
}

/** 앱 아이콘 숫자를 바꾼다. 권한을 확인하는 사이 더 새 숫자가 들어갔으면 그대로 둔다. */
async function setIconBadge(count: number, seq: number): Promise<void> {
    if (!canUseBadge() || !(await isBadgeGranted()) || seq !== appliedSeq) return;
    const { Badge } = await loadBadge();
    await Badge.set({ count });
}

/**
 * 동기화 호출 순번과, 숫자를 마지막으로 반영한 순번. 앱 복귀·방 입장·읽음 처리가 겹쳐 여러 번
 * 불릴 때 먼저 나간 조회가 늦게 돌아와 방금 줄인 숫자를 되돌리지 않게 한다. 마지막 조회가
 * 실패하면 그 전에 성공한 숫자가 남는다.
 */
let syncSeq = 0;
let appliedSeq = 0;

/**
 * 서버 미읽음 수를 한 번 조회해 홈 벨 배지와 앱 아이콘 배지에 같이 넣는다.
 * 실패하면 둘 다 직전 숫자를 그대로 두고 조용히 넘어간다.
 */
export async function syncUnreadBadges(): Promise<void> {
    const seq = ++syncSeq;

    try {
        const count = await getUnreadNotificationCount();
        if (seq < appliedSeq) return;
        appliedSeq = seq;
        setNotificationUnreadCount(count);
        await setIconBadge(count, seq);
    } catch (err: unknown) {
        console.error("[badge] 미읽음 배지 동기화 실패:", err);
    }
}

/** 로그인이 끝나면(로그아웃·탈퇴·세션 만료·제재) 벨과 아이콘 배지를 지운다. 이전 계정의 숫자가 남지 않게 한다. */
export async function clearUnreadBadges(): Promise<void> {
    // 진행 중인 동기화가 끝나서 이전 계정의 숫자를 다시 박지 못하게 한다.
    appliedSeq = ++syncSeq;
    setNotificationUnreadCount(0);
    if (!canUseBadge()) return;

    try {
        if (!(await isBadgeGranted())) return;
        const { Badge } = await loadBadge();
        await Badge.clear();
    } catch (err: unknown) {
        console.error("[badge] 앱 아이콘 배지 초기화 실패:", err);
    }
}
