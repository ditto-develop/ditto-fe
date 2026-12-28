import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  getNotificationUnreadCount,
  setNotificationUnreadCount,
} from "@/features/notification/lib/notificationUnreadStore";

/**
 * 미읽음 배지(홈 벨·앱 아이콘) 동기화가 지켜야 하는 것.
 *
 * 1. 벨은 어디서나 바꾸고, 아이콘은 iOS + 배지 플러그인이 있는 빌드에서만 바꾼다 — 원격 URL
 *    로드라 플러그인이 없는 옛 앱 빌드와 웹에서도 같은 코드가 실행된다.
 * 2. 알림 권한이 허용되기 전에는 숫자를 바꾸지 않는다 — 플러그인 `set()` 이 배지 전용 권한
 *    창을 먼저 띄워 FCM 알림 권한을 영영 못 묻게 만든다.
 * 3. 겹쳐 불리면 먼저 나간 조회가 나중 숫자를 되돌리지 않는다.
 */

const getUnreadNotificationCount = vi.fn(async (): Promise<number> => 0);
vi.mock("@/features/notification/api/notificationApi", () => ({
  getUnreadNotificationCount: () => getUnreadNotificationCount(),
}));

const checkPermissions = vi.fn(async (): Promise<{ display: string }> => ({ display: "granted" }));
const set = vi.fn<(options: { count: number }) => Promise<void>>(async () => {});
const clear = vi.fn(async () => {});
vi.mock("@capawesome/capacitor-badge", () => ({
  // Capacitor 플러그인은 모든 프로퍼티 접근을 가상 메서드로 만드는 Proxy다.
  Badge: new Proxy(
    {
      checkPermissions: () => checkPermissions(),
      set: (options: { count: number }) => set(options),
      clear: () => clear(),
    },
    {
      get(target, property, receiver) {
        if (property === "then") throw new Error("Capacitor plugin must not be awaited directly");
        return Reflect.get(target, property, receiver);
      },
    },
  ),
}));

const getPlatform = vi.fn(() => "ios");
const isPluginAvailable = vi.fn(() => true);
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => getPlatform() !== "web",
    getPlatform: () => getPlatform(),
    isPluginAvailable: () => isPluginAvailable(),
  },
}));

// node 환경이다. platform.ts 는 `typeof window` 만 본다.
beforeAll(() => {
  Object.assign(globalThis, { window: {} });
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

afterEach(() => {
  vi.clearAllMocks();
  setNotificationUnreadCount(0);
  getPlatform.mockReturnValue("ios");
  isPluginAvailable.mockReturnValue(true);
  checkPermissions.mockResolvedValue({ display: "granted" });
  getUnreadNotificationCount.mockResolvedValue(0);
});

describe("syncUnreadBadges", () => {
  it("한 번 조회한 미읽음 수를 벨과 iOS 아이콘에 같이 넣는다", async () => {
    getUnreadNotificationCount.mockResolvedValueOnce(3);
    const { syncUnreadBadges } = await import("@/shared/lib/native/appBadge");

    await syncUnreadBadges();

    expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1);
    expect(getNotificationUnreadCount()).toBe(3);
    expect(set).toHaveBeenCalledWith({ count: 3 });
  });

  it.each([
    ["웹", "web", true],
    ["안드로이드", "android", true],
    ["배지 플러그인이 없는 옛 iOS 빌드", "ios", false],
  ])("%s에서는 벨만 바꾸고 아이콘은 건드리지 않는다", async (_label, platform, pluginAvailable) => {
    getPlatform.mockReturnValue(platform);
    isPluginAvailable.mockReturnValue(pluginAvailable);
    const { syncUnreadBadges, clearUnreadBadges } = await import("@/shared/lib/native/appBadge");

    getUnreadNotificationCount.mockResolvedValueOnce(3);
    await syncUnreadBadges();
    expect(getNotificationUnreadCount()).toBe(3);
    await clearUnreadBadges();
    expect(getNotificationUnreadCount()).toBe(0);

    expect(checkPermissions).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it.each(["prompt", "denied"])("알림 권한이 %s 이면 벨만 바꾸고 아이콘은 건드리지 않는다", async (display) => {
    checkPermissions.mockResolvedValueOnce({ display });
    getUnreadNotificationCount.mockResolvedValueOnce(3);
    const { syncUnreadBadges } = await import("@/shared/lib/native/appBadge");

    await syncUnreadBadges();

    expect(getNotificationUnreadCount()).toBe(3);
    expect(set).not.toHaveBeenCalled();
  });

  it("겹쳐 불리면 먼저 나간 조회가 늦게 와도 나중 숫자를 되돌리지 않는다", async () => {
    let resolveFirst: (count: number) => void = () => {};
    getUnreadNotificationCount
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(0);
    const { syncUnreadBadges } = await import("@/shared/lib/native/appBadge");

    const first = syncUnreadBadges();
    await vi.waitFor(() => expect(getUnreadNotificationCount).toHaveBeenCalledTimes(1));
    await syncUnreadBadges();
    resolveFirst(5);
    await first;

    expect(getNotificationUnreadCount()).toBe(0);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ count: 0 });
  });

  it("권한을 확인하는 사이 새 동기화가 끝났으면 늦은 쪽이 아이콘을 되돌리지 않는다", async () => {
    let grantFirst: (value: { display: string }) => void = () => {};
    checkPermissions.mockImplementationOnce(() => new Promise((resolve) => { grantFirst = resolve; }));
    getUnreadNotificationCount.mockResolvedValueOnce(5).mockResolvedValueOnce(0);
    const { syncUnreadBadges } = await import("@/shared/lib/native/appBadge");

    const first = syncUnreadBadges();
    await vi.waitFor(() => expect(checkPermissions).toHaveBeenCalledTimes(1));
    await syncUnreadBadges();
    grantFirst({ display: "granted" });
    await first;

    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ count: 0 });
  });

  it("조회가 실패하면 던지지 않고 직전 숫자를 그대로 둔다", async () => {
    setNotificationUnreadCount(2);
    getUnreadNotificationCount.mockRejectedValueOnce(new Error("network"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { syncUnreadBadges } = await import("@/shared/lib/native/appBadge");

    await expect(syncUnreadBadges()).resolves.toBeUndefined();
    expect(getNotificationUnreadCount()).toBe(2);
    expect(set).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe("겹친 동기화 중 마지막이 실패", () => {
  it("먼저 성공한 숫자를 버리지 않는다", async () => {
    let resolveFirst: (count: number) => void = () => {};
    getUnreadNotificationCount
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockRejectedValueOnce(new Error("network"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { syncUnreadBadges } = await import("@/shared/lib/native/appBadge");

    const first = syncUnreadBadges();
    await syncUnreadBadges();
    resolveFirst(3);
    await first;

    expect(getNotificationUnreadCount()).toBe(3);
    expect(set).toHaveBeenCalledWith({ count: 3 });
    consoleError.mockRestore();
  });
});

describe("clearUnreadBadges", () => {
  it("배지를 지우고, 진행 중이던 동기화가 이전 계정의 숫자를 다시 박지 못하게 한다", async () => {
    let resolveCount: (count: number) => void = () => {};
    getUnreadNotificationCount.mockImplementationOnce(
      () => new Promise((resolve) => { resolveCount = resolve; }),
    );
    const { syncUnreadBadges, clearUnreadBadges } = await import("@/shared/lib/native/appBadge");

    const pending = syncUnreadBadges();
    setNotificationUnreadCount(2);
    await vi.waitFor(() => expect(getUnreadNotificationCount).toHaveBeenCalled());
    await clearUnreadBadges();
    resolveCount(4);
    await pending;

    expect(getNotificationUnreadCount()).toBe(0);
    expect(clear).toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });
});
