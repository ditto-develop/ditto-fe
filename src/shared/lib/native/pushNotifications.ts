import type { PluginListenerHandle } from "@capacitor/core";

import {
    markChatRoomNotificationsRead,
    markNotificationRead,
} from "@/features/notification/api/notificationApi";
import { API_ERROR_CODE, hasApiErrorCode } from "@/shared/lib/api/apiError";
import { externalApiFetch, whenRefreshSettled } from "@/shared/lib/api/externalClient";
import { trackEvent, type NotificationLinkKind } from "@/shared/lib/analytics";
import { markPushEntry } from "@/shared/lib/navigation";
import { clearUnreadBadges, syncUnreadBadges } from "@/shared/lib/native/appBadge";
import { openNotificationSettings } from "@/shared/lib/native/appSettings";
import { openExternalUrl, toExternalUrl, toInternalPath } from "@/shared/lib/native/appShell";
import {
    clearForegroundNotifications,
    showForegroundNotification,
} from "@/shared/lib/native/localNotifications";
import type { NativePlatform } from "@/shared/lib/native/platform";
import { getNativePlatform, isNativeApp } from "@/shared/lib/native/platform";

/**
 * 원격 푸시(FCM). BE가 발송한다.
 *
 * 계약 정본은 BE 위키 `Frontend-Push-Guide` 다. 이 파일이 구현하는 항목:
 *   §1 토큰 등록 · §2 토큰 해제 · §3 payload(`deepLink` 이동 + `notificationId` 읽음 처리)
 *
 * 모든 알림 발송과 일정 판단은 서버가 담당한다. `localNotifications.ts`는 이미 도착한
 * FCM을 Android 포그라운드에서도 배너로 표시하기 위한 보조 계층일 뿐이다.
 *
 * 웹 푸시는 쓰지 않는다. `getToken`의 `vapidKey`/서비스워커 경로는 웹 전용인데,
 * 아래 모든 진입점이 `isNativeApp()`으로 막혀 있어 웹에서는 아무 일도 일어나지 않는다.
 *
 * ⚠️ 서버로 보내는 토큰은 **FCM 등록 토큰**이어야 한다. BE는 iOS/Android 모두 FCM
 * Admin SDK 한 경로로 쏘기 때문에, iOS에서 APNs 디바이스 토큰(64자 hex)을 올리면
 * 등록은 성공하고 발송만 전부 실패한다. `@capacitor-firebase/messaging`의
 * `getToken()`이 주는 값이 FCM 토큰이다(콜론이 섞인 150~170자).
 *
 * ⚠️ 플러그인을 **정적 import 하지 않는다.** 정적으로 걸면 firebase 웹 구현이
 * 초기 로드 청크(약 44KB)에 들어가는데, 같은 번들이 웹에서도 돌기 때문에
 * 푸시를 쓸 일이 없는 브라우저 방문자 전원이 그 비용을 낸다.
 * 아래 `loadMessaging()`으로 **네이티브 게이트를 통과한 뒤에만** 불러온다.
 */

/** 네이티브에서만 호출된다. 웹 번들의 초기 로드에서 firebase를 떼어내기 위한 지연 로딩. */
async function loadMessaging() {
    // 플러그인 Proxy 자체를 반환하면 Promise가 가상의 then()을 호출해 멈춘다.
    // 모듈 객체를 반환하고 호출부에서 플러그인을 꺼낸다.
    return import("@capacitor-firebase/messaging");
}

/**
 * 진행 중인 기기 토큰 폐기(`deleteToken`).
 *
 * 폐기는 FCM 서버 왕복이라 초 단위로 걸릴 수 있는데, 로그아웃 화면 전환을 여기에
 * 매달 이유가 없다(2026-09-08: 로그아웃이 몇 초씩 멈춰 보이던 원인 중 하나).
 * 대신 promise를 들고 있다가 **다음 토큰 발급이 시작되기 전에** 기다린다 —
 * 폐기와 재발급이 겹치면 방금 받은 새 토큰이 지워질 수 있다.
 */
let tokenDeletion: Promise<void> | null = null;

/** 폐기가 진행 중이면 끝날 때까지 기다린다. 실패는 발급을 막지 않는다. */
async function awaitTokenDeletion(): Promise<void> {
    if (!tokenDeletion) return;
    await tokenDeletion;
}

/** 네이티브 브리지가 응답하지 않아도 로그아웃·탈퇴를 이 이상 붙잡지 않는다. */
const RELEASE_TIMEOUT_MS = 3000;

/**
 * `promise`를 최대 `ms`만큼만 기다린다. 그 안에 끝났으면 true 를 돌려준다.
 *
 * 넘어가면 **기다리기를 포기할 뿐 요청을 취소하지는 않는다** — 이미 나간 해제
 * 요청은 그대로 BE에서 처리된다. 네이티브 브리지(APNs 미배선 등)가 응답하지
 * 않을 때 로그아웃·탈퇴가 통째로 멈추는 것만 막는 장치다.
 */
function waitAtMost(promise: Promise<unknown>, ms: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), ms);
        const done = () => {
            clearTimeout(timer);
            resolve(true);
        };
        promise.then(done, done);
    });
}

/**
 * 푸시 등록 기능 플래그 겸 킬 스위치.
 *
 * BE 디바이스 토큰 API는 2026-08-27 라이브 스펙에서 확인된다
 * (`POST/DELETE /api/v1/notifications/devices`). 배포 워크플로의 Build 스텝이
 * `NEXT_PUBLIC_PUSH_ENABLED=true` 를 넣어 프로덕션에서는 켜져 있고,
 * 문제가 생기면 그 값만 빼서 되돌릴 수 있다.
 */
const isPushEnabled = (): boolean => process.env.NEXT_PUBLIC_PUSH_ENABLED === "true";

/**
 * 포그라운드에서 푸시를 받았을 때 쏘는 인앱 이벤트.
 *
 * 앱이 떠 있는 동안에는 OS가 배너를 띄우지 않을 수 있어(BE 위키 §앱 구현 노트)
 * 화면이 스스로 다시 읽어야 한다. 네이티브 레이어가 feature/라우터를 직접 알지
 * 않도록 이벤트만 쏜다 — `SANCTION_EVENT`와 같은 방식이다.
 */
export const PUSH_RECEIVED_EVENT = "ditto:push-received";

/** 열려 있는 화면(알림 센터 등)에 "다시 읽어라"고 알린다. 웹에서는 호출되지 않는다. */
function notifyPushReceived(): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(PUSH_RECEIVED_EVENT));
}

export type DevicePlatform = "IOS" | "ANDROID";

type DeviceRegistrationBody = {
    token: string;
    platform: DevicePlatform;
};

/**
 * 등록 응답.
 *
 * `registered`는 "이번 호출로 이 토큰이 내 소유가 됐는지"다. 이미 내 토큰이던
 * 재호출이면 `false`인데 **이것도 실패가 아니다**(BE 위키 §1). 성공/실패는
 * `success`가 말하고, 그건 `externalApiFetch`가 이미 예외로 갈라 준다.
 */
type DeviceRegisterResponse = {
    registered: boolean;
};

/**
 * Capacitor 플랫폼 문자열을 BE 계약의 enum으로 바꾼다.
 * BE는 대문자 IOS/ANDROID만 받는다(BE 위키 §1).
 * 웹은 등록 대상이 아니므로 null이며, 호출부가 요청을 건너뛴다.
 */
export function toDevicePlatform(platform: NativePlatform): DevicePlatform | null {
    if (platform === "ios") return "IOS";
    if (platform === "android") return "ANDROID";
    return null;
}

/** BE 계약: 같은 토큰 재등록은 멱등이다(행이 늘지 않는다). */
function postDeviceToken(token: string): Promise<DeviceRegisterResponse | null> {
    const platform = toDevicePlatform(getNativePlatform());
    if (!platform) return Promise.resolve(null);

    const body: DeviceRegistrationBody = { token, platform };

    return externalApiFetch<DeviceRegisterResponse>("/api/v1/notifications/devices", {
        method: "POST",
        body,
    });
}

/**
 * 현재 기기의 FCM 토큰을 BE에 (재)등록한다.
 *
 * 권한을 새로 묻지도, 리스너를 달지도 않는다 — 이미 초기화가 끝난 뒤 등록만
 * 되돌려야 할 때 쓴다(예: 탈퇴를 시도했다가 실패해서 해제를 취소해야 할 때).
 * 최초 초기화는 `initPushNotifications`가 담당한다.
 */
export async function registerDeviceToken(): Promise<void> {
    if (!isNativeApp() || !isPushEnabled()) return;

    try {
        // 직전 로그아웃/탈퇴의 폐기가 아직 돌고 있으면 새 토큰이 그 폐기에 휩쓸린다.
        await awaitTokenDeletion();
        const { FirebaseMessaging } = await loadMessaging();
        const { token } = await FirebaseMessaging.getToken();
        if (!token) return;
        await postDeviceToken(token);
    } catch (err: unknown) {
        console.error("[push] 디바이스 토큰 등록 실패:", err);
    }
}

/**
 * 이 기기의 OS 알림 권한.
 *
 * - `prompt`: 아직 묻지 않았다. 시스템 권한 창을 띄울 수 있다(Android 의 `prompt-with-rationale` 포함).
 * - `denied`: 거절했다. **OS 가 시스템 창을 다시 띄우지 않는다** — iOS 는 설치당 한 번, Android 13+ 는
 *   두 번 거절하면 끝이다. 켤 길은 설정 앱뿐이다(`appSettings.ts`).
 * - `unsupported`: 웹이거나 푸시 플래그가 꺼져 있거나 권한을 읽지 못했다. 물을 대상이 아니다.
 */
export type PushPermission = "granted" | "denied" | "prompt" | "unsupported";

function toPushPermission(receive: string): Exclude<PushPermission, "unsupported"> {
    if (receive === "granted") return "granted";
    if (receive === "denied") return "denied";
    return "prompt";
}

/** OS 알림 권한을 읽는다. 묻지 않는다(창이 뜨지 않는다). 던지지 않는다. */
export async function getPushPermission(): Promise<PushPermission> {
    if (!isNativeApp() || !isPushEnabled()) return "unsupported";
    try {
        const { FirebaseMessaging } = await loadMessaging();
        const { receive } = await FirebaseMessaging.checkPermissions();
        return toPushPermission(receive);
    } catch (err: unknown) {
        console.error("[push] 알림 권한 확인 실패:", err);
        return "unsupported";
    }
}

/**
 * `requestPushPermission` 의 결과.
 * - `granted`: 이미 허용이었거나 방금 허용했다. 토큰 등록까지 마쳤다.
 * - `denied`: 시스템 창에서 방금 거절했다.
 * - `opened_settings`: 이미 거절 상태라 설정 앱을 열었다. 결과는 앱으로 돌아온 뒤에 다시 읽어야 안다
 *   (돌아오면 `initPushNotifications` 의 `appStateChange` 가 토큰을 다시 등록한다).
 * - `settings_unavailable`: 거절 상태인데 설정을 열 플러그인이 없다(옛 앱 바이너리). 안내 문구만 보여 준다.
 * - `unsupported`: 웹 등 물을 대상이 아니다.
 */
export type PushPermissionRequestOutcome =
    | "granted"
    | "denied"
    | "opened_settings"
    | "settings_unavailable"
    | "unsupported";

/**
 * 알림을 켜려고 할 때 지금 할 수 있는 일을 한다. 아직 안 물었으면 시스템 창, 거절했으면 설정 앱이다.
 * 로그인 이후에만 부른다(토큰 등록 API 가 인증을 요구한다). 던지지 않는다.
 */
export async function requestPushPermission(): Promise<PushPermissionRequestOutcome> {
    const current = await getPushPermission();
    if (current === "unsupported") return "unsupported";
    if (current === "granted") {
        await registerDeviceToken();
        return "granted";
    }
    if (current === "denied") {
        return (await openNotificationSettings()) ? "opened_settings" : "settings_unavailable";
    }

    try {
        const { FirebaseMessaging } = await loadMessaging();
        const permission = await FirebaseMessaging.requestPermissions();
        const granted = permission.receive === "granted";
        trackEvent("push_permission_result", { granted });
        if (!granted) return "denied";
        await registerDeviceToken();
        return "granted";
    } catch (err: unknown) {
        console.error("[push] 알림 권한 요청 실패:", err);
        return "denied";
    }
}

/** 로그아웃·탈퇴 시 호출. 기기에 다른 계정이 로그인해도 이전 계정 푸시가 가지 않게 한다. */
export async function unregisterDeviceToken(token: string): Promise<void> {
    if (!isNativeApp() || !isPushEnabled() || !token) return;
    await externalApiFetch<null>(
        `/api/v1/notifications/devices/${encodeURIComponent(token)}`,
        { method: "DELETE" },
    ).catch((err: unknown) => {
        // 8301은 계정 전환 뒤 이전 계정의 로그아웃에서 나오는 정상 경로다. 무시한다.
        if (hasApiErrorCode(err, API_ERROR_CODE.DEVICE_NOT_OWNED)) return;
        // 나머지 실패도 로그아웃 자체는 막지 않는다.
        console.error("[push] 디바이스 토큰 해제 실패:", err);
    });
}

/** 알림 payload에서 앱 내부 경로 딥링크를 꺼낸다. BE 계약: `data.deepLink` (BE 위키 §3). */
export function extractDeepLink(data: unknown): string | null {
    const deepLink = rawDeepLinkOf(data);
    return deepLink === null ? null : toInternalPath(deepLink);
}

/** 알림 payload의 딥링크가 앱 밖 https 주소면 그 주소를 꺼낸다. 앱 경로로 읽히면 null 이다. */
export function extractExternalLink(data: unknown): string | null {
    const deepLink = rawDeepLinkOf(data);
    return deepLink === null ? null : toExternalUrl(deepLink);
}

function linkKindOf(path: string | null, externalUrl: string | null): NotificationLinkKind {
    if (path !== null) return "app";
    if (externalUrl !== null) return "external";
    return "none";
}

function rawDeepLinkOf(data: unknown): string | null {
    if (!data || typeof data !== "object") return null;
    const deepLink = (data as Record<string, unknown>).deepLink;
    return typeof deepLink === "string" ? deepLink : null;
}

/**
 * 알림 payload에서 알림 센터 행 id를 꺼낸다. BE 계약: `data.notificationId`.
 *
 * FCM 규격상 `data` 값은 **전부 문자열**이라 숫자로 되돌린다. 값이 없거나
 * 숫자가 아니면 읽음 처리를 건너뛴다 — 이동까지 막을 이유는 없다.
 */
export function extractNotificationId(data: unknown): number | null {
    if (!data || typeof data !== "object") return null;
    const raw = (data as Record<string, unknown>).notificationId;
    if (typeof raw !== "string" && typeof raw !== "number") return null;
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * 이미 그 화면을 보고 있는가.
 *
 * 채팅방을 열어 둔 채 그 방의 메시지를 받으면 알림을 띄우지 않는다 — 화면에 바로 뜨는
 * 메시지를 배너로 한 번 더 알리면 성가시기만 하다. 그 외에는(다른 방, 홈, 알림 센터)
 * 전부 띄운다.
 *
 * 딥링크를 모르면 **띄운다** — 안 띄워서 놓치는 쪽이 중복으로 뜨는 쪽보다 나쁘다.
 *
 * 딥링크 쿼리는 화면 안의 상태(매칭 화면의 탭)를 고르므로 지금 URL 에도 같은 값이 있어야 같은 화면이다.
 * 요청하기 탭을 보는 중에 온 대화 신청(`/matching/?tab=accept`)은 띄운다.
 */
export function isViewingDeepLink(deepLink: string | null, currentUrl: string): boolean {
    if (!deepLink) return false;
    if (normalizePath(deepLink) !== normalizePath(currentUrl)) return false;
    const currentQuery = new URLSearchParams(queryOf(currentUrl));
    return [...new URLSearchParams(queryOf(deepLink))].every(([key, value]) => currentQuery.get(key) === value);
}

function queryOf(url: string): string {
    return url.split("#")[0].split("?")[1] ?? "";
}

function currentUrlOf(location: Location): string {
    return `${location.pathname}${location.search}`;
}

/** 쿼리·해시와 끝 슬래시를 떼어 경로끼리 비교할 수 있게 한다. */
function normalizePath(value: string): string {
    return (value.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
}

const CHAT_ROOM_PATH = /^\/chat\/(one-on-one|group)\/[^/]+$/;

/**
 * 채팅방 딥링크면 방을 가리키는 비교 키(정규화한 경로)를, 아니면 null 을 돌려준다.
 * 끝 슬래시·쿼리가 달라도 같은 방이면 같은 키다.
 */
export function toChatRoomKey(deepLink: string | null): string | null {
    if (!deepLink) return null;
    const path = normalizePath(deepLink);
    return CHAT_ROOM_PATH.test(path) ? path : null;
}

/** 채팅방 비교 키(`toChatRoomKey`)에서 방 ID 를 꺼낸다. 숫자가 아니면 null. */
function toChatRoomId(roomKey: string): number | null {
    const id = Number(roomKey.slice(roomKey.lastIndexOf("/") + 1));
    return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * 보고 있는 방의 알림 센터 행을 읽음으로 넘기고, 넘긴 게 있으면 아이콘 배지를 다시 맞춘다.
 * 안 넘기면 방에서 메시지를 다 읽어도 그 수가 미읽음 수·아이콘 배지에 그대로 남는다.
 */
async function markChatRoomRead(roomKey: string): Promise<void> {
    const roomId = toChatRoomId(roomKey);
    if (roomId === null) return;
    try {
        const marked = await markChatRoomNotificationsRead(roomId);
        if (marked > 0) {
            notifyPushReceived();
            await syncUnreadBadges();
        }
    } catch (err: unknown) {
        console.error("[push] 같은 방 알림 읽음 처리 실패:", err);
    }
}

/**
 * `path` 가 채팅방이면 알림 센터에 남은 그 방 알림을 모두 지운다. 채팅방이 아니면
 * 아무것도 하지 않는다. 방에 들어갔다면(알림 탭이든 목록에서든) 남은 알림은 이미 본
 * 메시지라 남겨 둘 이유가 없다.
 *
 * 부르는 곳: 알림 탭(`openNotification`), 경로 변경(`ClientLayout`), 앱 복귀(채팅방을
 * 열어 둔 채 백그라운드에 있는 동안 쌓인 알림).
 *
 * - 원격 푸시: delivered 목록의 `data.deepLink` 로 고른다. iOS 만 payload 를
 *   돌려주고, Android 는 FCM SDK 가 그린 알림의 payload 를 읽을 수 없어 아무것도
 *   고르지 못한다(BE 가 `android.notification.tag` 를 실어 줘야 한다).
 * - 포그라운드 로컬 배너: 두 플랫폼 모두 `clearForegroundNotifications` 가 지운다.
 * - 앱 안 알림 센터: 그 방의 채팅 알림을 서버에서 읽음으로 넘긴다(`markChatRoomRead`).
 *
 * 화면 이동과 무관한 정리라 실패해도 조용히 넘어간다.
 */
export async function clearChatRoomNotifications(path: string | null): Promise<void> {
    const roomKey = toChatRoomKey(path);
    if (!roomKey || !isNativeApp()) return;
    const isSameRoom = (deepLink: string) => toChatRoomKey(toInternalPath(deepLink)) === roomKey;

    await Promise.all([
        clearForegroundNotifications(isSameRoom),
        markChatRoomRead(roomKey),
        (async () => {
            try {
                const { FirebaseMessaging } = await loadMessaging();
                const { notifications } = await FirebaseMessaging.getDeliveredNotifications();
                const sameRoom = notifications.filter(
                    ({ data }) => toChatRoomKey(extractDeepLink(data)) === roomKey,
                );
                if (sameRoom.length > 0) {
                    await FirebaseMessaging.removeDeliveredNotifications({ notifications: sameRoom });
                }
            } catch (err: unknown) {
                console.error("[push] 같은 방 알림 정리 실패:", err);
            }
        })(),
    ]);
}

/**
 * 앱이 떠 있는 동안 도착한 푸시를 눈에 보이게 그린다.
 *
 * 포그라운드 배너·소리는 **두 플랫폼 모두 여기 한 곳만** 담당한다. 안드로이드는 OS 가
 * 포그라운드 푸시를 그려 주지 않고, iOS 는 `capacitor.config.ts` 의 `presentationOptions`
 * 에서 `alert`·`sound` 를 일부러 뺐다 — 넣으면 iOS 가 네이티브에서 바로 배너를 띄워
 * 아래 `isViewingDeepLink` 검사를 건너뛰므로, 보고 있는 채팅방의 메시지도 배너·소리가
 * 나고 다른 방 메시지는 두 번 뜬다(BE 위키 Frontend-App-Push-Login-Fix-Request §1).
 * 제목·본문이 아예 없는 data-only 푸시는 그릴 게 없어 건너뛴다.
 */
function presentInForeground(notification: { title?: string; body?: string; data?: unknown }): void {
    const { title, body, data } = notification;
    if (!title && !body) return;

    const internalPath = extractDeepLink(data);
    const currentUrl = typeof window === "undefined" ? "" : currentUrlOf(window.location);
    if (isViewingDeepLink(internalPath, currentUrl)) return;

    void showForegroundNotification({
        title: title ?? "ditto",
        body: body ?? "",
        // 외부 주소도 실어 둬야 배너를 탭했을 때 openNotification 이 연다.
        deepLink: internalPath ?? extractExternalLink(data),
        notificationId: extractNotificationId(data),
    });
}

/**
 * 포그라운드로 받은 푸시가 **지금 보고 있는 화면**의 것이면 알림 센터 행을 읽음으로 넘긴다.
 * 배너를 띄우지 않는 조건(`presentInForeground`)과 같은 판정이다. 실패해도 조용히 넘어간다.
 */
async function markReadIfViewing(data: unknown): Promise<void> {
    const notificationId = extractNotificationId(data);
    if (notificationId === null || typeof window === "undefined") return;
    if (!isViewingDeepLink(extractDeepLink(data), currentUrlOf(window.location))) return;
    try {
        await markNotificationRead(notificationId);
        notifyPushReceived();
    } catch (err: unknown) {
        console.error("[push] 보고 있는 화면의 알림 읽음 처리 실패:", err);
    }
}

/**
 * 알림 탭 이동이 문서 로드와 진행 중인 refresh 를 기다리는 상한. 넘기면 그대로 이동한다.
 * 콜드 스타트 스플래시 상한(ClientLayout `BOOT_SPLASH_MAX_MS`, 6초)보다 짧게 둔다.
 */
const NAVIGATE_WAIT_MAX_MS = 5000;

/**
 * 지금 문서의 로드(window `load`)가 끝난 다음 틱에 resolve 한다. 문서가 없으면(테스트) 다음 틱.
 *
 * 앱이 꺼진 채 푸시를 탭하면 탭 이벤트는 플러그인이 쥐고 있다가 리스너가 붙는 순간(로그인 확인
 * 직후) 넘어온다. 그때 첫 문서는 아직 이미지·스크립트를 받는 중일 수 있다. 채팅방·평가 딥링크는
 * 정적 export 라 문서를 새로 받는 이동이 되고, iOS 웹뷰는 끝나지 않은 첫 문서를 취소(-999)한다.
 * Capacitor 는 그 취소를 로드 실패로 보고 `app-offline.html`("연결할 수 없어요")로 바꾼다
 * (2026-10-26). load 이벤트 처리 도중에 이동을 시작하지 않으려고 한 틱 더 미룬다.
 */
function whenDocumentLoaded(): Promise<void> {
    return new Promise<void>((resolve) => {
        const resolveNextTick = () => setTimeout(resolve, 0);
        if (typeof document === "undefined" || document.readyState === "complete") {
            resolveNextTick();
            return;
        }
        window.addEventListener("load", resolveNextTick, { once: true });
    });
}

/**
 * 이 문서에서 알림 탭이 이동을 맡았는지.
 *
 * 콜드 스타트는 루트("/")에서 세션을 확인한 뒤 홈으로 보내는데(ClientLayout), 그 확인이 탭보다
 * 늦게 끝나면 딥링크를 홈으로 덮는다. 문서를 새로 받는 이동이면 도중에 끼어들기까지 한다.
 * 이동을 기다리는 동안이나 문서를 받는 동안에는 주소가 아직 "/" 라 경로로는 가릴 수 없어 표시를 둔다.
 */
let notificationNavigationPending = false;

/** 알림 탭이 이동을 맡았으면 true 를 돌려주고 표시를 지운다. 루트 → 홈 리다이렉트가 한 번 확인한다. */
export function consumeNotificationNavigation(): boolean {
    const pending = notificationNavigationPending;
    notificationNavigationPending = false;
    return pending;
}

/**
 * 알림을 탭했을 때. 원격 푸시 배너와 포그라운드 로컬 배너(`presentInForeground`) 모두 여기로 온다.
 * 탭은 곧 확인이므로 알림 센터의 행도 읽음으로 넘긴다(BE 위키 §앱 구현 노트).
 * 이동은 문서 로드와 진행 중인 refresh 가 끝난 뒤에 한다(`whenDocumentLoaded`, `whenRefreshSettled`).
 * 채팅방처럼 문서를 새로 받는 이동은 진행 중인 refresh 응답을 끊는다.
 */
export function openNotification(data: unknown, navigate: (path: string) => void): void {
    const notificationId = extractNotificationId(data);
    // 읽음 처리는 화면 이동을 막을 만한 작업이 아니므로 실패해도 조용히 넘어간다.
    if (notificationId !== null) {
        void markNotificationRead(notificationId)
            // 알림 센터가 떠 있다면(딥링크가 없어 이동하지 않는 경우 등)
            // 방금 바뀐 읽음 상태를 반영해야 한다.
            .then(() => {
                notifyPushReceived();
                return syncUnreadBadges();
            })
            .catch(() => undefined);
    }

    // `deepLink` 키가 아예 없을 수 있다(BE 위키 §3) — 그때는 앱만 열고 끝낸다.
    const path = extractDeepLink(data);
    const externalUrl = extractExternalLink(data);
    // 이미 그 방을 보고 있으면 이동해도 경로가 그대로라 경로 변경 쪽 정리가 돌지 않는다.
    void clearChatRoomNotifications(path);
    // 딥링크 경로 자체는 싣지 않는다 — 방 번호가 그대로 들어 있다. 종류만 본다.
    trackEvent("notification_open", {
        has_deep_link: path !== null || externalUrl !== null,
        link_kind: linkKindOf(path, externalUrl),
    });
    // 앱 문서를 새로 받지 않고 기본 브라우저로 넘어가므로 문서 로드를 기다리지 않는다.
    if (externalUrl) {
        console.log(`[push] 외부 주소 열기: ${new URL(externalUrl).host}`);
        openExternalUrl(externalUrl);
        return;
    }
    if (!path) {
        if (rawDeepLinkOf(data) !== null) console.warn("[push] 열 수 없는 deepLink 라 앱만 연다");
        return;
    }
    notificationNavigationPending = true;
    // 그 화면의 뒤로 버튼이 이전 문서 대신 홈으로 가게 표시한다(navigation.goBackFromEntryScreen).
    markPushEntry(path);
    void navigateWhenReady(path, navigate);
}

async function navigateWhenReady(path: string, navigate: (path: string) => void): Promise<void> {
    const waitStartedAt = Date.now();
    const ready = whenDocumentLoaded().then(whenRefreshSettled);
    const settledInTime = await waitAtMost(ready, NAVIGATE_WAIT_MAX_MS);
    // 경로는 남기지 않는다. 방 번호가 들어 있다.
    console.log(`[push] 알림 이동: ${Date.now() - waitStartedAt}ms 기다림${settledInTime ? "" : " (상한 도달)"}`);
    navigate(path);
}

type PushOptions = {
    navigate: (path: string) => void;
};

/**
 * 푸시 권한 요청 + 토큰 등록 + 알림 탭 처리.
 *
 * 로그인 이후에 호출해야 한다. 토큰 등록 API가 인증을 요구하므로 비로그인
 * 상태에서 부르면 401이 난다.
 *
 * 반환값은 리스너 정리 함수다.
 */
export async function initPushNotifications({ navigate }: PushOptions): Promise<() => void> {
    if (!isNativeApp() || !isPushEnabled()) return () => {};

    const { FirebaseMessaging } = await loadMessaging();
    const handles: PluginListenerHandle[] = [];
    let active = true;
    let retrying = false;

    const submitToken = (token: string) => {
        if (!active || !token) return;
        postDeviceToken(token).catch((err: unknown) => {
            console.error("[push] 디바이스 토큰 등록 실패:", err);
        });
    };

    // FCM 토큰은 앱 재설치·데이터 삭제·주기적 갱신으로 바뀐다. 바뀔 때마다 다시 등록한다.
    handles.push(
        await FirebaseMessaging.addListener("tokenReceived", ({ token }) => submitToken(token)),
    );

    /**
     * 앱이 떠 있는 동안 도착한 푸시.
     *
     * 세 가지를 한다:
     *  1. 화면이 목록·미읽음 수를 다시 읽도록 알린다. 읽음 처리는 하지 않는다 —
     *     사용자가 본 게 아니다. **단, 지금 보고 있는 방의 메시지는 화면에 바로 떴으니
     *     읽음으로 넘긴다** — 안 그러면 방에서 대화하는 동안 받은 메시지 수만큼 아이콘
     *     배지가 쌓인다.
     *  2. **로컬 알림으로 직접 배너를 띄운다.** OS 가 포그라운드 푸시를 그려 주지 않아
     *     (안드로이드는 아예) 채팅 알림이 안 온다는 신고가 있었다(2026-09-15 QA).
     *     지금 그 방을 보고 있으면 띄우지 않는다.
     *  3. 아이콘 배지를 서버 미읽음 수에 다시 맞춘다. iOS 는 `presentationOptions` 의
     *     `badge` 로 payload 숫자를 먼저 박는다.
     */
    handles.push(
        await FirebaseMessaging.addListener("notificationReceived", (event) => {
            notifyPushReceived();
            presentInForeground(event.notification);
            void markReadIfViewing(event.notification.data).then(() => syncUnreadBadges());
        }),
    );

    /** 알림을 탭해서 앱이 열렸을 때. */
    handles.push(
        await FirebaseMessaging.addListener("notificationActionPerformed", (event) => {
            openNotification(event.notification.data, navigate);
        }),
    );

    try {
        const permission = await FirebaseMessaging.requestPermissions();
        /*
         * 거절률이 높으면 재방문이 통째로 막힌다 — 이 서비스는 주 단위 이벤트(매칭 결과,
         * 대화 시작)를 푸시로 알리기 때문에, 권한이 없으면 돌아올 계기 자체가 사라진다.
         */
        trackEvent("push_permission_result", { granted: permission.receive === "granted" });
        if (permission.receive === "granted") {
            // 계정 전환 직후라면 이전 계정의 토큰 폐기가 끝난 뒤에 발급받아야 한다.
            await awaitTokenDeletion();
            // tokenReceived 는 갱신 시에만 오므로, 최초 1회는 직접 가져와야 한다.
            const { token } = await FirebaseMessaging.getToken();
            submitToken(token);
        }
    } catch (err: unknown) {
        /**
         * iOS는 APNs 배선(GoogleService-Info.plist 번들 등록 + APNs 키 업로드)이
         * 끝나기 전까지 `getToken()`이 실패한다. 여기서 그대로 던지면 위에서 등록한
         * 리스너를 정리할 방법이 사라지므로(정리 함수를 못 돌려준다) 삼킨다.
         */
        console.error("[push] 토큰 발급 실패:", err);
    }

    // 로그인 직후 — 앱을 끈 동안 푸시가 박아 둔 숫자를 지금의 미읽음 수로 맞춘다.
    // 권한 요청이 끝난 뒤여야 한다(appBadge.ts `isBadgeGranted`).
    void syncUnreadBadges();

    // 설정에서 권한을 허용했거나 최초 등록 때 네트워크가 끊겼다면 복귀 시 복구한다.
    const retryRegistration = async () => {
        if (!active || retrying) return;
        retrying = true;
        try {
            const permission = await FirebaseMessaging.checkPermissions();
            if (!active || permission.receive !== "granted") return;
            await awaitTokenDeletion();
            if (!active) return;
            const { token } = await FirebaseMessaging.getToken();
            if (active && token) await postDeviceToken(token);
        } catch (err: unknown) {
            console.error("[push] 디바이스 토큰 재등록 실패:", err);
        } finally {
            retrying = false;
        }
    };
    const onOnline = () => { void retryRegistration(); };
    const { App } = await import("@capacitor/app");
    handles.push(
        await App.addListener("appStateChange", ({ isActive }) => {
            if (!isActive) return;
            void retryRegistration();
            // 방 알림을 먼저 읽음으로 넘기고 나서 배지를 맞춰야 그 수가 빠진다.
            void clearChatRoomNotifications(window.location.pathname).then(() => syncUnreadBadges());
        }),
    );
    window.addEventListener("online", onOnline);

    return () => {
        active = false;
        window.removeEventListener("online", onOnline);
        handles.forEach((handle) => {
            handle.remove().catch(() => {});
        });
    };
}

/**
 * 로그아웃·탈퇴 시 푸시 수신을 완전히 끊는다.
 *
 * 두 단계 모두 필요하다:
 *   1. BE에서 토큰-회원 연결 해제 — 안 하면 이 기기로 이전 계정의 알림이 계속 온다
 *   2. 기기의 FCM 토큰 폐기 — 다음 로그인 때 새 토큰을 받는다
 *
 * ⚠️ **세션이 아직 살아 있을 때 호출해야 한다.** 1번이 인증을 요구하므로
 * 로그아웃/탈퇴 요청보다 **먼저** 불러야 한다. 순서가 뒤집히면 401 → refresh
 * 재시도 → 실패로 끝나 BE에 토큰이 남고, 이 기기로 이전 계정 알림이 계속 온다.
 *
 * 기다리는 것은 1번뿐이다(2번은 세션과 무관해 백그라운드로 넘긴다).
 * 어느 쪽이 실패해도, 응답이 없어도(3초 상한) 로그아웃 자체는 막지 않는다.
 */
export async function releasePushToken(): Promise<void> {
    if (!isNativeApp()) return;
    // 이전 계정의 미읽음 수가 아이콘에 남지 않게 한다. 세션과 무관해 기다리지 않는다.
    void clearUnreadBadges();
    await waitAtMost(unlinkThenDiscardToken(), RELEASE_TIMEOUT_MS);
}

async function unlinkThenDiscardToken(): Promise<void> {
    try {
        const { FirebaseMessaging } = await loadMessaging();
        // 해제 요청에 토큰이 필요하므로 폐기 전에 먼저 읽는다.
        const { token } = await FirebaseMessaging.getToken();
        // BE 해제는 **세션이 살아 있는 동안** 끝내야 하므로 여기서 기다린다.
        await unregisterDeviceToken(token);
        // 기기 토큰 폐기는 세션과 무관하다. 기다리지 않는다(위 tokenDeletion 주석).
        tokenDeletion = FirebaseMessaging.deleteToken()
            .catch((err: unknown) => {
                console.error("[push] 기기 토큰 폐기 실패:", err);
            })
            .finally(() => {
                tokenDeletion = null;
            });
    } catch (err: unknown) {
        console.error("[push] 토큰 해제 실패:", err);
    }
}
