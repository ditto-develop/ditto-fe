import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * 푸시 모듈이 BE 위키 `Frontend-Push-Guide` 계약을 지키는지 고정한다.
 *
 * 1. 플래그가 꺼져 있거나 웹이면 **네트워크를 치지 않고 권한도 묻지 않는다.**
 *    킬 스위치가 진짜 스위치여야 하고, 웹 방문자에게 권한 팝업이 뜨면 안 된다.
 * 2. 등록은 대문자 enum(`IOS`/`ANDROID`)으로 나간다(§1).
 * 3. 알림 탭은 `deepLink` 이동 + `notificationId` 읽음 처리, 포그라운드 수신은
 *    읽음 처리 없이 재조회만 한다(§3 · §앱 구현 노트).
 */

// 실제 클라이언트는 항상 Promise 다. 등록 응답 형태는 BE 위키 §1(`registered`).
const externalApiFetch = vi.fn(async () => ({ registered: true }));
const whenRefreshSettled = vi.fn(async () => {});
vi.mock("@/shared/lib/api/externalClient", () => ({
  externalApiFetch: (...args: unknown[]) => externalApiFetch(...args),
  whenRefreshSettled: () => whenRefreshSettled(),
}));

const appAddListener = vi.fn(async () => ({ remove: async () => {} }));
vi.mock("@capacitor/app", () => ({
  App: { addListener: (...args: unknown[]) => appAddListener(...(args as [])) },
}));
const checkPermissions = vi.fn(async () => ({ receive: "granted" }));
const requestPermissions = vi.fn(async () => ({ receive: "granted" }));
const getToken = vi.fn(async () => ({ token: "fcm-token" }));
const deleteToken = vi.fn(async () => {});
const addListener = vi.fn(async () => ({ remove: async () => {} }));
const getDeliveredNotifications = vi.fn(
  async (): Promise<{ notifications: Array<{ id: string; data?: unknown }> }> => ({
    notifications: [],
  }),
);
const removeDeliveredNotifications = vi.fn(async () => {});
vi.mock("@capacitor-firebase/messaging", () => ({
  // Capacitor 플러그인은 모든 프로퍼티 접근을 가상 메서드로 만드는 Proxy다.
  // async 함수의 반환값으로 직접 쓰면 Promise가 then을 읽는 회귀를 잡는다.
  FirebaseMessaging: new Proxy({
    checkPermissions: () => checkPermissions(),
    requestPermissions: (...a: unknown[]) => requestPermissions(...(a as [])),
    getToken: (...a: unknown[]) => getToken(...(a as [])),
    deleteToken: (...a: unknown[]) => deleteToken(...(a as [])),
    addListener: (...a: unknown[]) => addListener(...(a as [])),
    getDeliveredNotifications: () => getDeliveredNotifications(),
    removeDeliveredNotifications: (...a: unknown[]) => removeDeliveredNotifications(...(a as [])),
  }, {
    get(target, property, receiver) {
      if (property === "then") throw new Error("Capacitor plugin must not be awaited directly");
      return Reflect.get(target, property, receiver);
    },
  }),
}));

const isNativePlatform = vi.fn(() => false);
const getPlatform = vi.fn(() => "web");
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => isNativePlatform(),
    getPlatform: () => getPlatform(),
  },
}));

const clearForegroundNotifications = vi.fn<(matches: (deepLink: string) => boolean) => Promise<void>>(
  async () => {},
);
const showForegroundNotification = vi.fn<(banner: { deepLink: string | null }) => Promise<void>>(async () => {});
vi.mock("@/shared/lib/native/localNotifications", () => ({
  clearForegroundNotifications: (matches: (deepLink: string) => boolean) =>
    clearForegroundNotifications(matches),
  showForegroundNotification: (banner: { deepLink: string | null }) => showForegroundNotification(banner),
}));

const markNotificationRead = vi.fn(async () => undefined);
const markChatRoomNotificationsRead = vi.fn(async (): Promise<number> => 0);
vi.mock("@/features/notification/api/notificationApi", () => ({
  markNotificationRead: (...a: unknown[]) => markNotificationRead(...(a as [])),
  markChatRoomNotificationsRead: (...a: unknown[]) => markChatRoomNotificationsRead(...(a as [])),
}));

const openNotificationSettings = vi.fn(async (): Promise<boolean> => true);
vi.mock("@/shared/lib/native/appSettings", () => ({
  openNotificationSettings: () => openNotificationSettings(),
}));

const syncUnreadBadges = vi.fn(async () => {});
const clearUnreadBadges = vi.fn(async () => {});
vi.mock("@/shared/lib/native/appBadge", () => ({
  syncUnreadBadges: () => syncUnreadBadges(),
  clearUnreadBadges: () => clearUnreadBadges(),
}));

/**
 * 이 스위트는 node 환경에서 돈다(vitest.config.ts — DOM 이 필요 없는 순수 로직 전용).
 * 푸시 모듈이 `window` 를 쓰는 곳은 두 군데뿐이다: 네이티브 판정(platform.ts 의
 * `typeof window`)과 포그라운드 수신 이벤트 발행. EventTarget 하나면 둘 다 충족되므로
 * jsdom 을 devDependency 로 끌어오지 않는다. 외부 주소 열기(`location.assign`)는 쓰는 테스트에서 바꿔 끼운다.
 */
beforeAll(() => {
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { location: { pathname: "/home/", search: "", assign: () => {} } }),
  });
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

const disposers: Array<() => void> = [];

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  vi.clearAllMocks();
  getPlatform.mockReturnValue("web");
  delete process.env.NEXT_PUBLIC_PUSH_ENABLED;
});

/** 네이티브 + 플래그 ON 상태에서 초기화하고, 등록된 리스너를 이름으로 꺼내 준다. */
async function initOnNative(navigate = vi.fn()) {
  isNativePlatform.mockReturnValue(true);
  getPlatform.mockReturnValue("ios");
  process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";

  const push = await import("@/shared/lib/native/pushNotifications");
  const dispose = await push.initPushNotifications({ navigate });
  disposers.push(dispose);

  const listenerFor = (event: string) => {
    const call = addListener.mock.calls.find(([name]) => name === event);
    if (!call) throw new Error(`리스너 미등록: ${event}`);
    return call[1] as (payload: unknown) => void;
  };

  return { dispose, listenerFor, navigate };
}

describe("toDevicePlatform", () => {
  it.each([
    ["ios", "IOS"],
    ["android", "ANDROID"],
  ] as const)("%s → %s", async (input, expected) => {
    const { toDevicePlatform } = await import("@/shared/lib/native/pushNotifications");
    expect(toDevicePlatform(input)).toBe(expected);
  });

  it("웹은 등록 대상이 아니므로 null", async () => {
    const { toDevicePlatform } = await import("@/shared/lib/native/pushNotifications");
    expect(toDevicePlatform("web")).toBeNull();
  });
});

describe("initPushNotifications 게이팅", () => {
  it("웹에서는 권한을 묻지도, 리스너를 달지도 않는다", async () => {
    isNativePlatform.mockReturnValue(false);
    process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";

    const { initPushNotifications } = await import("@/shared/lib/native/pushNotifications");
    await initPushNotifications({ navigate: () => {} });

    expect(requestPermissions).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
    expect(addListener).not.toHaveBeenCalled();
  });

  it("네이티브라도 플래그가 꺼져 있으면 권한을 묻지 않는다", async () => {
    isNativePlatform.mockReturnValue(true);
    // NEXT_PUBLIC_PUSH_ENABLED 미설정 = 꺼짐

    const { initPushNotifications } = await import("@/shared/lib/native/pushNotifications");
    await initPushNotifications({ navigate: () => {} });

    expect(requestPermissions).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
  });
});

describe("unregisterDeviceToken 게이팅", () => {
  it("웹에서는 요청을 보내지 않는다", async () => {
    isNativePlatform.mockReturnValue(false);
    process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";

    const { unregisterDeviceToken } = await import("@/shared/lib/native/pushNotifications");
    await unregisterDeviceToken("tok");

    expect(externalApiFetch).not.toHaveBeenCalled();
  });

  it("토큰이 비어 있으면 요청을 보내지 않는다", async () => {
    isNativePlatform.mockReturnValue(true);
    process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";

    const { unregisterDeviceToken } = await import("@/shared/lib/native/pushNotifications");
    await unregisterDeviceToken("");

    expect(externalApiFetch).not.toHaveBeenCalled();
  });
});

/**
 * 로그아웃 체감 속도의 회귀 방지(2026-09-08).
 *
 * BE 해제(§2)는 세션이 살아 있는 동안 끝나야 하므로 기다리지만, 기기 토큰 폐기는
 * FCM 왕복이라 여기에 화면 전환을 매달면 로그아웃이 몇 초씩 멈춰 보인다.
 * 대신 다음 발급이 그 폐기를 기다린다 — 겹치면 새 토큰이 지워진다.
 */
describe("releasePushToken", () => {
  /** 아직 끝나지 않은 폐기를 하나 만들어 둔다. */
  async function releaseWithPendingDeletion() {
    isNativePlatform.mockReturnValue(true);
    getPlatform.mockReturnValue("ios");
    process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";

    let settled = false;
    let finish = () => {};
    const deletion = new Promise<void>((resolve) => {
      finish = () => {
        settled = true;
        resolve();
      };
    });
    deleteToken.mockImplementationOnce(() => deletion);

    const push = await import("@/shared/lib/native/pushNotifications");
    await push.releasePushToken();

    return { push, deletion, finish, isSettled: () => settled };
  }

  /** 폐기까지 마무리해 모듈 상태를 다음 테스트로 흘리지 않는다. */
  async function flush(finish: () => void, deletion: Promise<void>) {
    finish();
    await deletion;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("BE 해제는 기다리고, 기기 토큰 폐기는 기다리지 않는다", async () => {
    const { deletion, finish, isSettled } = await releaseWithPendingDeletion();

    expect(externalApiFetch).toHaveBeenCalledWith("/api/v1/notifications/devices/fcm-token", {
      method: "DELETE",
    });
    expect(deleteToken).toHaveBeenCalled();
    expect(isSettled()).toBe(false);

    await flush(finish, deletion);
  });

  it("폐기가 끝나기 전에는 새 토큰을 발급받지 않는다", async () => {
    const { push, deletion, finish } = await releaseWithPendingDeletion();
    getToken.mockClear();

    const registering = push.registerDeviceToken();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getToken).not.toHaveBeenCalled();

    await flush(finish, deletion);
    await registering;
    expect(getToken).toHaveBeenCalled();
  });

  it("웹에서는 아무것도 하지 않는다", async () => {
    isNativePlatform.mockReturnValue(false);
    process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";

    const { releasePushToken } = await import("@/shared/lib/native/pushNotifications");
    await releasePushToken();

    expect(getToken).not.toHaveBeenCalled();
    expect(deleteToken).not.toHaveBeenCalled();
    expect(externalApiFetch).not.toHaveBeenCalled();
  });
});

describe("extractDeepLink", () => {
  it("data.deepLink 를 내부 경로로 바꾼다", async () => {
    const { extractDeepLink } = await import("@/shared/lib/native/pushNotifications");
    expect(extractDeepLink({ deepLink: "/chat/one-on-one/12/" })).toBe("/chat/one-on-one/12/");
    expect(extractDeepLink({ deepLink: "https://ditto.pics/profile/8/" })).toBe("/profile/8/");
  });

  it("외부 호스트 · 비정상 payload 는 거부한다", async () => {
    const { extractDeepLink } = await import("@/shared/lib/native/pushNotifications");
    expect(extractDeepLink({ deepLink: "https://evil.example.com/x/" })).toBeNull();
    expect(extractDeepLink({ deepLink: 42 })).toBeNull();
    expect(extractDeepLink({})).toBeNull();
    expect(extractDeepLink(null)).toBeNull();
    expect(extractDeepLink("문자열")).toBeNull();
  });
});

describe("extractExternalLink", () => {
  it("앱 밖 https 주소만 꺼낸다", async () => {
    const { extractExternalLink } = await import("@/shared/lib/native/pushNotifications");
    const notion = "https://absorbed-platypus-f50.notion.site/abc";
    expect(extractExternalLink({ deepLink: notion })).toBe(notion);
  });

  it("앱 경로·우리 호스트·https 가 아닌 주소·비정상 payload 는 null 이다", async () => {
    const { extractExternalLink } = await import("@/shared/lib/native/pushNotifications");
    expect(extractExternalLink({ deepLink: "/quiz/current/" })).toBeNull();
    expect(extractExternalLink({ deepLink: "https://ditto.pics/profile/8/" })).toBeNull();
    expect(extractExternalLink({ deepLink: "http://example.com/" })).toBeNull();
    expect(extractExternalLink({ deepLink: "javascript:alert(1)" })).toBeNull();
    expect(extractExternalLink({ deepLink: 42 })).toBeNull();
    expect(extractExternalLink(null)).toBeNull();
  });
});

describe("extractNotificationId", () => {
  it("FCM data 는 전부 문자열이므로 숫자로 되돌린다", async () => {
    const { extractNotificationId } = await import("@/shared/lib/native/pushNotifications");
    expect(extractNotificationId({ notificationId: "8821" })).toBe(8821);
  });

  it("없거나 숫자가 아니면 null — 읽음 처리만 건너뛰고 이동은 막지 않는다", async () => {
    const { extractNotificationId } = await import("@/shared/lib/native/pushNotifications");
    expect(extractNotificationId({ notificationId: "abc" })).toBeNull();
    expect(extractNotificationId({ notificationId: "0" })).toBeNull();
    expect(extractNotificationId({})).toBeNull();
    expect(extractNotificationId(null)).toBeNull();
  });
});

describe("네이티브 초기화 이후 동작", () => {
  it("최초 토큰을 BE 계약대로 등록한다(대문자 platform)", async () => {
    await initOnNative();

    expect(requestPermissions).toHaveBeenCalled();
    expect(externalApiFetch).toHaveBeenCalledWith("/api/v1/notifications/devices", {
      method: "POST",
      body: { token: "fcm-token", platform: "IOS" },
    });
  });

  it("tokenReceived 로 토큰이 갱신되면 다시 등록한다", async () => {
    const { listenerFor } = await initOnNative();
    externalApiFetch.mockClear();

    listenerFor("tokenReceived")({ token: "rotated-token" });

    expect(externalApiFetch).toHaveBeenCalledWith("/api/v1/notifications/devices", {
      method: "POST",
      body: { token: "rotated-token", platform: "IOS" },
    });
  });

  it("알림 탭: deepLink 로 이동하고 notificationId 를 읽음 처리한다", async () => {
    const { listenerFor, navigate } = await initOnNative();

    listenerFor("notificationActionPerformed")({
      notification: {
        data: { notificationId: "8821", type: "CHAT_MESSAGE", deepLink: "/chat/one-on-one/305/" },
      },
    });

    expect(markNotificationRead).toHaveBeenCalledWith(8821);
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/chat/one-on-one/305/"));
    // 탭이 띄운 같은 방 알림 정리가 다음 테스트로 새지 않게 끝까지 돌린다.
    await vi.waitFor(() => expect(getDeliveredNotifications).toHaveBeenCalled());
  });

  it("알림 탭: 외부 https 주소면 앱 라우터로 가지 않고 앱 밖 브라우저로 연다", async () => {
    const { listenerFor, navigate } = await initOnNative();
    const assign = vi.fn();
    window.location.assign = assign;

    listenerFor("notificationActionPerformed")({
      notification: {
        data: {
          notificationId: "8821",
          type: "SYSTEM_NOTICE",
          deepLink: "https://absorbed-platypus-f50.notion.site/abc",
        },
      },
    });

    expect(assign).toHaveBeenCalledWith("https://absorbed-platypus-f50.notion.site/abc");
    expect(markNotificationRead).toHaveBeenCalledWith(8821);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("포그라운드 수신: 외부 주소도 로컬 배너에 실어 탭했을 때 열 수 있게 한다", async () => {
    const { listenerFor } = await initOnNative();
    showForegroundNotification.mockClear();

    listenerFor("notificationReceived")({
      notification: {
        title: "새 공지",
        data: { notificationId: "8821", deepLink: "https://absorbed-platypus-f50.notion.site/abc" },
      },
    });

    expect(showForegroundNotification).toHaveBeenCalledWith(
      expect.objectContaining({ deepLink: "https://absorbed-platypus-f50.notion.site/abc" }),
    );
  });

  it("알림 탭: deepLink 키가 없으면 이동 없이 읽음 처리만 한다", async () => {
    const { listenerFor, navigate } = await initOnNative();

    listenerFor("notificationActionPerformed")({
      notification: { data: { notificationId: "8821", type: "SYSTEM_NOTICE" } },
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(markNotificationRead).toHaveBeenCalledWith(8821);
  });

  it("포그라운드 로컬 배너 탭도 원격 푸시 탭처럼 읽음 처리 후 이동한다", async () => {
    const { openNotification } = await import("@/shared/lib/native/pushNotifications");
    const navigate = vi.fn();

    // 로컬 배너 extra 에는 이미 파싱된 값(숫자 id·내부 경로)이 실린다.
    openNotification({ deepLink: "/chat/one-on-one/305/", notificationId: 8821 }, navigate);

    expect(markNotificationRead).toHaveBeenCalledWith(8821);
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/chat/one-on-one/305/"));
    // 탭이 띄운 같은 방 알림 정리가 다음 테스트로 새지 않게 끝까지 돌린다.
    await vi.waitFor(() => expect(getDeliveredNotifications).toHaveBeenCalled());
  });

  it("포그라운드 수신은 읽음 처리 없이 재조회 이벤트만 쏜다", async () => {
    const { listenerFor } = await initOnNative();
    const onPush = vi.fn();
    const { PUSH_RECEIVED_EVENT } = await import("@/shared/lib/native/pushNotifications");
    window.addEventListener(PUSH_RECEIVED_EVENT, onPush);

    listenerFor("notificationReceived")({ notification: { data: { notificationId: "1" } } });

    expect(onPush).toHaveBeenCalled();
    expect(markNotificationRead).not.toHaveBeenCalled();
    window.removeEventListener(PUSH_RECEIVED_EVENT, onPush);
  });

  it("포그라운드 수신: 지금 보고 있는 방의 메시지는 읽음 처리한 뒤 아이콘 배지를 맞춘다", async () => {
    const { listenerFor } = await initOnNative();
    syncUnreadBadges.mockClear();
    window.location.pathname = "/chat/one-on-one/305/";

    listenerFor("notificationReceived")({
      notification: {
        title: "상대방",
        body: "안녕",
        data: { notificationId: "8821", deepLink: "/chat/one-on-one/305/" },
      },
    });

    await vi.waitFor(() => expect(syncUnreadBadges).toHaveBeenCalled());
    expect(markNotificationRead).toHaveBeenCalledWith(8821);
    expect(markNotificationRead.mock.invocationCallOrder[0]).toBeLessThan(
      syncUnreadBadges.mock.invocationCallOrder[0],
    );
    window.location.pathname = "/home/";
  });

  it("포그라운드 수신: 다른 방 메시지는 읽음 처리하지 않고 배지만 맞춘다", async () => {
    const { listenerFor } = await initOnNative();
    syncUnreadBadges.mockClear();
    window.location.pathname = "/chat/one-on-one/306/";

    listenerFor("notificationReceived")({
      notification: { data: { notificationId: "8821", deepLink: "/chat/one-on-one/305/" } },
    });

    await vi.waitFor(() => expect(syncUnreadBadges).toHaveBeenCalled());
    expect(markNotificationRead).not.toHaveBeenCalled();
    window.location.pathname = "/home/";
  });
});

/**
 * 콜드 스타트 푸시 탭(2026-10-26): 첫 문서가 다 뜨기 전에 문서를 새로 받는 이동을 시작하면
 * iOS 웹뷰가 첫 문서를 취소하고 Capacitor 가 오프라인 화면으로 바꾼다. 이동은 load 뒤에 한다.
 * 채팅방 경로를 쓰면 같은 방 알림 정리가 다음 테스트로 새므로 정적 경로로 고정한다.
 */
describe("알림 탭 이동 시점", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "document");
    vi.useRealTimers();
  });

  it("문서 로드가 끝나기 전에는 이동하지 않고, load 뒤에 이동한다", async () => {
    const { openNotification } = await import("@/shared/lib/native/pushNotifications");
    const doc = { readyState: "loading" };
    Object.assign(globalThis, { document: doc });
    const navigate = vi.fn();

    openNotification({ deepLink: "/matching/group/" }, navigate);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(navigate).not.toHaveBeenCalled();

    doc.readyState = "complete";
    window.dispatchEvent(new Event("load"));

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/matching/group/"));
  });

  it("load 가 오지 않아도 5초 상한이 지나면 이동한다", async () => {
    vi.useFakeTimers();
    const { openNotification } = await import("@/shared/lib/native/pushNotifications");
    Object.assign(globalThis, { document: { readyState: "loading" } });
    const navigate = vi.fn();

    openNotification({ deepLink: "/matching/group/" }, navigate);
    await vi.advanceTimersByTimeAsync(4999);
    expect(navigate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(navigate).toHaveBeenCalledWith("/matching/group/");
  });

  it("진행 중인 refresh 가 끝나기 전에는 이동하지 않는다", async () => {
    const { openNotification } = await import("@/shared/lib/native/pushNotifications");
    let settleRefresh = () => {};
    whenRefreshSettled.mockImplementationOnce(() => new Promise<void>((resolve) => (settleRefresh = resolve)));
    const navigate = vi.fn();

    openNotification({ deepLink: "/chat/one-on-one/305/" }, navigate);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(navigate).not.toHaveBeenCalled();

    settleRefresh();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/chat/one-on-one/305/"));
  });

  it("refresh 가 끝나지 않아도 5초 상한이 지나면 이동한다", async () => {
    vi.useFakeTimers();
    const { openNotification } = await import("@/shared/lib/native/pushNotifications");
    whenRefreshSettled.mockImplementationOnce(() => new Promise<void>(() => {}));
    const navigate = vi.fn();

    openNotification({ deepLink: "/chat/one-on-one/305/" }, navigate);
    await vi.advanceTimersByTimeAsync(4999);
    expect(navigate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(navigate).toHaveBeenCalledWith("/chat/one-on-one/305/");
  });

  it("딥링크로 이동을 맡은 탭만 루트 → 홈 리다이렉트를 한 번 막는다", async () => {
    const push = await import("@/shared/lib/native/pushNotifications");
    // 앞선 테스트의 탭이 남긴 표시를 비운다.
    push.consumeNotificationNavigation();

    push.openNotification({ notificationId: 8821 }, vi.fn());
    expect(push.consumeNotificationNavigation()).toBe(false);

    push.openNotification({ deepLink: "/matching/group/" }, vi.fn());
    expect(push.consumeNotificationNavigation()).toBe(true);
    expect(push.consumeNotificationNavigation()).toBe(false);

    // 외부 주소는 기본 브라우저로 넘어가 앱 문서가 그대로라 홈 리다이렉트를 막지 않는다.
    isNativePlatform.mockReturnValue(true);
    window.location.assign = vi.fn();
    push.openNotification({ deepLink: "https://absorbed-platypus-f50.notion.site/abc" }, vi.fn());
    expect(push.consumeNotificationNavigation()).toBe(false);
  });
});

describe("앱 아이콘 배지", () => {
  it("로그인 후 초기화가 끝나면 한 번 맞춘다", async () => {
    await initOnNative();
    expect(syncUnreadBadges).toHaveBeenCalled();
  });

  it("알림 탭으로 읽음 처리한 뒤 맞춘다", async () => {
    const { openNotification } = await import("@/shared/lib/native/pushNotifications");

    openNotification({ notificationId: 8821 }, vi.fn());

    await vi.waitFor(() => expect(syncUnreadBadges).toHaveBeenCalled());
  });

  it("로그아웃·탈퇴 시 지운다", async () => {
    isNativePlatform.mockReturnValue(true);
    getPlatform.mockReturnValue("ios");
    const { releasePushToken } = await import("@/shared/lib/native/pushNotifications");

    await releasePushToken();

    expect(clearUnreadBadges).toHaveBeenCalled();
  });
});

describe("toChatRoomKey", () => {
  it("1:1·그룹 채팅방이면 끝 슬래시·쿼리를 뗀 경로를 돌려준다", async () => {
    const { toChatRoomKey } = await import("@/shared/lib/native/pushNotifications");
    expect(toChatRoomKey("/chat/one-on-one/305/")).toBe("/chat/one-on-one/305");
    expect(toChatRoomKey("/chat/group/7/?from=push")).toBe("/chat/group/7");
  });

  it("채팅방이 아니면 null", async () => {
    const { toChatRoomKey } = await import("@/shared/lib/native/pushNotifications");
    expect(toChatRoomKey("/chat/")).toBeNull();
    expect(toChatRoomKey("/home/")).toBeNull();
    expect(toChatRoomKey(null)).toBeNull();
  });
});

describe("알림 탭 시 같은 채팅방 알림 정리", () => {
  /** fire-and-forget 정리는 플러그인을 지연 import 하므로 끝날 때까지 기다린다. */
  const settled = async () => {
    await vi.waitFor(() => expect(getDeliveredNotifications).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  it("남은 원격 푸시 중 같은 방 것만 지우고, 포그라운드 배너도 같은 방 기준으로 지운다", async () => {
    const { listenerFor } = await initOnNative();
    const sameRoom = { id: "a", data: { deepLink: "https://ditto.pics/chat/one-on-one/305/" } };
    const sameRoomNoSlash = { id: "b", data: { deepLink: "/chat/one-on-one/305" } };
    getDeliveredNotifications.mockResolvedValueOnce({
      notifications: [
        sameRoom,
        { id: "c", data: { deepLink: "/chat/one-on-one/306/" } },
        sameRoomNoSlash,
        { id: "d", data: { deepLink: "/home/" } },
        { id: "e" },
      ],
    });

    listenerFor("notificationActionPerformed")({
      notification: { data: { notificationId: "1", deepLink: "/chat/one-on-one/305/" } },
    });
    await settled();

    expect(removeDeliveredNotifications).toHaveBeenCalledWith({
      notifications: [sameRoom, sameRoomNoSlash],
    });
    const matches = clearForegroundNotifications.mock.calls[0][0];
    expect(matches("/chat/one-on-one/305/")).toBe(true);
    expect(matches("/chat/one-on-one/306/")).toBe(false);
  });

  it("앱 복귀 시 지금 보고 있는 채팅방의 알림을 지운다", async () => {
    const { dispose } = await initOnNative();
    const notification = { id: "a", data: { deepLink: "/chat/group/7/" } };
    getDeliveredNotifications.mockResolvedValueOnce({ notifications: [notification] });
    window.location.pathname = "/chat/group/7/";

    const onAppState = appAddListener.mock.calls.at(-1)?.[1] as unknown as (
      state: { isActive: boolean },
    ) => void;
    onAppState({ isActive: true });

    await vi.waitFor(() =>
      expect(removeDeliveredNotifications).toHaveBeenCalledWith({ notifications: [notification] }),
    );
    window.location.pathname = "/home/";
    dispose();
  });

  it("채팅방이 아닌 경로·웹에서는 아무것도 지우지 않는다", async () => {
    const { clearChatRoomNotifications } = await import("@/shared/lib/native/pushNotifications");

    isNativePlatform.mockReturnValue(true);
    await clearChatRoomNotifications("/home/");
    await clearChatRoomNotifications(null);
    isNativePlatform.mockReturnValue(false);
    await clearChatRoomNotifications("/chat/group/7/");

    expect(getDeliveredNotifications).not.toHaveBeenCalled();
    expect(clearForegroundNotifications).not.toHaveBeenCalled();
    expect(markChatRoomNotificationsRead).not.toHaveBeenCalled();
  });

  it("방에 들어가면 그 방 알림을 서버에서도 읽음 처리하고, 넘긴 게 있으면 배지를 맞춘다", async () => {
    const { clearChatRoomNotifications } = await import("@/shared/lib/native/pushNotifications");
    isNativePlatform.mockReturnValue(true);
    getPlatform.mockReturnValue("ios");
    markChatRoomNotificationsRead.mockResolvedValueOnce(2);

    await clearChatRoomNotifications("/chat/one-on-one/305/");

    expect(markChatRoomNotificationsRead).toHaveBeenCalledWith(305);
    expect(syncUnreadBadges).toHaveBeenCalledTimes(1);
  });

  it("넘긴 알림이 없으면 배지를 다시 조회하지 않는다", async () => {
    const { clearChatRoomNotifications } = await import("@/shared/lib/native/pushNotifications");
    isNativePlatform.mockReturnValue(true);
    getPlatform.mockReturnValue("ios");

    await clearChatRoomNotifications("/chat/group/7/");

    expect(markChatRoomNotificationsRead).toHaveBeenCalledWith(7);
    expect(syncUnreadBadges).not.toHaveBeenCalled();
  });

  it("채팅방이 아닌 알림을 탭하면 아무것도 지우지 않는다", async () => {
    const { listenerFor } = await initOnNative();

    listenerFor("notificationActionPerformed")({
      notification: { data: { notificationId: "1", deepLink: "/home/" } },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(getDeliveredNotifications).not.toHaveBeenCalled();
    expect(clearForegroundNotifications).not.toHaveBeenCalled();
  });

  it("같은 방 원격 푸시가 없으면 remove 를 부르지 않는다", async () => {
    const { listenerFor } = await initOnNative();

    listenerFor("notificationActionPerformed")({
      notification: { data: { notificationId: "1", deepLink: "/chat/group/7/" } },
    });
    await settled();

    expect(getDeliveredNotifications).toHaveBeenCalled();
    expect(removeDeliveredNotifications).not.toHaveBeenCalled();
  });
});

describe("디바이스 재등록 복구", () => {
  it("앱 복귀 시 권한을 다시 확인하고 등록한다", async () => {
    const { dispose } = await initOnNative();
    externalApiFetch.mockClear();
    const callback = appAddListener.mock.calls.at(-1)?.[1] as unknown as (state: { isActive: boolean }) => void;
    callback({ isActive: true });
    await vi.waitFor(() => expect(externalApiFetch).toHaveBeenCalledWith(
      "/api/v1/notifications/devices",
      { method: "POST", body: { token: "fcm-token", platform: "IOS" } },
    ));
    dispose();
  });

  it("온라인 복귀 시 재등록하고 정리 후에는 호출하지 않는다", async () => {
    const { dispose } = await initOnNative();
    externalApiFetch.mockClear();
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(externalApiFetch).toHaveBeenCalled());
    dispose();
    externalApiFetch.mockClear();
    window.dispatchEvent(new Event("online"));
    await Promise.resolve();
    expect(externalApiFetch).not.toHaveBeenCalled();
  });

  it("복귀해도 권한이 거절되어 있으면 토큰을 등록하지 않는다", async () => {
    const { dispose } = await initOnNative();
    externalApiFetch.mockClear();
    checkPermissions.mockResolvedValueOnce({ receive: "denied" });
    const callback = appAddListener.mock.calls.at(-1)?.[1] as unknown as (state: { isActive: boolean }) => void;
    callback({ isActive: true });
    await vi.waitFor(() => expect(checkPermissions).toHaveBeenCalled());
    expect(externalApiFetch).not.toHaveBeenCalled();
    dispose();
  });
});

/**
 * 알림 권한 재요청(퀴즈 완료 화면). OS 가 거절 상태면 시스템 창은 다시 뜨지 않으므로 설정 앱을 연다.
 */
describe("getPushPermission / requestPushPermission", () => {
  async function onNative() {
    isNativePlatform.mockReturnValue(true);
    getPlatform.mockReturnValue("ios");
    process.env.NEXT_PUBLIC_PUSH_ENABLED = "true";
    return import("@/shared/lib/native/pushNotifications");
  }

  it("웹이나 플래그 꺼짐이면 묻지도 읽지도 않는다", async () => {
    isNativePlatform.mockReturnValue(false);
    const push = await import("@/shared/lib/native/pushNotifications");
    expect(await push.getPushPermission()).toBe("unsupported");
    expect(await push.requestPushPermission()).toBe("unsupported");
    expect(checkPermissions).not.toHaveBeenCalled();
    expect(requestPermissions).not.toHaveBeenCalled();
  });

  it.each([
    ["granted", "granted"],
    ["denied", "denied"],
    ["prompt", "prompt"],
    ["prompt-with-rationale", "prompt"],
  ])("OS %s → %s", async (receive, expected) => {
    const push = await onNative();
    checkPermissions.mockResolvedValueOnce({ receive });
    expect(await push.getPushPermission()).toBe(expected);
  });

  it("아직 안 물었으면 시스템 창을 띄우고, 허용하면 토큰을 등록한다", async () => {
    const push = await onNative();
    checkPermissions.mockResolvedValueOnce({ receive: "prompt" });
    requestPermissions.mockResolvedValueOnce({ receive: "granted" });

    expect(await push.requestPushPermission()).toBe("granted");
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(externalApiFetch).toHaveBeenCalledWith(
      "/api/v1/notifications/devices",
      expect.objectContaining({ method: "POST" }),
    );
    expect(openNotificationSettings).not.toHaveBeenCalled();
  });

  it("시스템 창에서 거절하면 denied 이고 토큰을 등록하지 않는다", async () => {
    const push = await onNative();
    checkPermissions.mockResolvedValueOnce({ receive: "prompt" });
    requestPermissions.mockResolvedValueOnce({ receive: "denied" });

    expect(await push.requestPushPermission()).toBe("denied");
    expect(externalApiFetch).not.toHaveBeenCalled();
  });

  it("이미 거절 상태면 시스템 창 대신 설정 앱을 연다", async () => {
    const push = await onNative();
    checkPermissions.mockResolvedValueOnce({ receive: "denied" });

    expect(await push.requestPushPermission()).toBe("opened_settings");
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(openNotificationSettings).toHaveBeenCalledTimes(1);
  });

  it("거절 상태인데 옛 앱이라 설정을 못 열면 settings_unavailable", async () => {
    const push = await onNative();
    checkPermissions.mockResolvedValueOnce({ receive: "denied" });
    openNotificationSettings.mockResolvedValueOnce(false);

    expect(await push.requestPushPermission()).toBe("settings_unavailable");
  });
});
