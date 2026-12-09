import { afterEach, describe, expect, it, vi } from "vitest";

const schedule = vi.fn(async () => ({}));
const getPending = vi.fn(
  async (): Promise<{ notifications: Array<{ id: number }> }> => ({ notifications: [] }),
);
const cancel = vi.fn(async () => {});
const addListener = vi.fn(async () => ({ remove: async () => {} }));
const getDeliveredNotifications = vi.fn(
  async (): Promise<{ notifications: Array<{ id: number; extra?: unknown }> }> => ({
    notifications: [],
  }),
);
const removeDeliveredNotificationsById = vi.fn(async () => {});
const createChannel = vi.fn(async () => {});

vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    schedule: (...a: unknown[]) => schedule(...(a as [])),
    getPending: () => getPending(),
    cancel: (...a: unknown[]) => cancel(...(a as [])),
    addListener: (...a: unknown[]) => addListener(...(a as [])),
    getDeliveredNotifications: () => getDeliveredNotifications(),
    removeDeliveredNotificationsById: (...a: unknown[]) =>
      removeDeliveredNotificationsById(...(a as [])),
    createChannel: (...a: unknown[]) => createChannel(...(a as [])),
  },
}));

const isNativeApp = vi.fn(() => false);
const getNativePlatform = vi.fn((): "ios" | "android" | "web" => "web");
vi.mock("@/shared/lib/native/platform", () => ({
  isNativeApp: () => isNativeApp(),
  getNativePlatform: () => getNativePlatform(),
}));

afterEach(() => vi.clearAllMocks());

describe("initLocalNotifications 게이팅", () => {
  it("웹에서는 탭 리스너를 연결하거나 알림을 예약하지 않는다", async () => {
    isNativeApp.mockReturnValue(false);

    const { initLocalNotifications } = await import("@/shared/lib/native/localNotifications");
    await initLocalNotifications({ onOpen: () => {} });

    expect(addListener).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("네이티브에서도 프론트 자체 알림은 예약하지 않는다", async () => {
    isNativeApp.mockReturnValue(true);

    const { initLocalNotifications } = await import("@/shared/lib/native/localNotifications");
    await initLocalNotifications({ onOpen: () => {} });

    expect(addListener).toHaveBeenCalledWith(
      "localNotificationActionPerformed",
      expect.any(Function),
    );
    expect(schedule).not.toHaveBeenCalled();
  });
});

describe("clearLegacyScheduledNotifications", () => {
  it("웹에서는 아무것도 하지 않는다", async () => {
    isNativeApp.mockReturnValue(false);

    const { clearLegacyScheduledNotifications } = await import(
      "@/shared/lib/native/localNotifications"
    );
    await clearLegacyScheduledNotifications();

    expect(getPending).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("이전 버전의 주간 예약만 취소한다", async () => {
    isNativeApp.mockReturnValue(true);
    getPending.mockResolvedValueOnce({
      notifications: [{ id: 1000 }, { id: 1007 }, { id: 2000 }, { id: 2007 }, { id: 3000 }],
    });

    const { clearLegacyScheduledNotifications } = await import(
      "@/shared/lib/native/localNotifications"
    );
    await clearLegacyScheduledNotifications();

    expect(cancel).toHaveBeenCalledWith({
      notifications: [{ id: 1000 }, { id: 1007 }, { id: 2000 }, { id: 2007 }],
    });
  });
});

describe("showForegroundNotification", () => {
  it("정확한 알람을 요구하지 않는다 — Android 14+ 에서 설정 화면이 뜨지 않게", async () => {
    isNativeApp.mockReturnValue(true);
    const { showForegroundNotification } = await import("@/shared/lib/native/localNotifications");

    await showForegroundNotification({ title: "t", body: "b", deepLink: null, notificationId: null });

    const [{ notifications }] = schedule.mock.calls[0] as unknown as [
      { notifications: Array<{ isExactNotification?: boolean; schedule?: unknown }> },
    ];
    expect(notifications[0].isExactNotification).toBe(false);
    expect(notifications[0].schedule).toBeUndefined();
  });

  it("소리·진동이 켜진 채널과 기본 소리로 띄운다", async () => {
    isNativeApp.mockReturnValue(true);
    const { PUSH_CHANNEL_ID, showForegroundNotification } = await import(
      "@/shared/lib/native/localNotifications"
    );

    await showForegroundNotification({ title: "t", body: "b", deepLink: null, notificationId: null });

    const [{ notifications }] = schedule.mock.calls[0] as unknown as [
      { notifications: Array<{ channelId?: string; sound?: string }> },
    ];
    expect(notifications[0].channelId).toBe(PUSH_CHANNEL_ID);
    expect(notifications[0].sound).toBe("default");
  });
});

describe("알림 채널", () => {
  it("Android 에서는 진동이 켜진 디토 채널을 만든다 — 서버가 같은 id 로 보낸다", async () => {
    isNativeApp.mockReturnValue(true);
    getNativePlatform.mockReturnValue("android");
    const { initLocalNotifications } = await import("@/shared/lib/native/localNotifications");

    await initLocalNotifications({ onOpen: () => {} });

    expect(createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: "ditto_default", vibration: true, importance: 3 }),
    );
  });

  it("iOS·웹에서는 채널을 만들지 않는다", async () => {
    const { initLocalNotifications } = await import("@/shared/lib/native/localNotifications");

    isNativeApp.mockReturnValue(true);
    getNativePlatform.mockReturnValue("ios");
    await initLocalNotifications({ onOpen: () => {} });
    isNativeApp.mockReturnValue(false);
    getNativePlatform.mockReturnValue("web");
    await initLocalNotifications({ onOpen: () => {} });

    expect(createChannel).not.toHaveBeenCalled();
  });

  it("채널 생성이 실패해도 탭 리스너는 연결한다", async () => {
    isNativeApp.mockReturnValue(true);
    getNativePlatform.mockReturnValue("android");
    createChannel.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { initLocalNotifications } = await import("@/shared/lib/native/localNotifications");

    await initLocalNotifications({ onOpen: () => {} });

    expect(addListener).toHaveBeenCalledWith("localNotificationActionPerformed", expect.any(Function));
  });
});

describe("clearForegroundNotifications", () => {
  const isRoom305 = (deepLink: string) => deepLink.startsWith("/chat/one-on-one/305");

  it("웹에서는 아무것도 하지 않는다", async () => {
    isNativeApp.mockReturnValue(false);

    const { clearForegroundNotifications } = await import(
      "@/shared/lib/native/localNotifications"
    );
    await clearForegroundNotifications(isRoom305);

    expect(getDeliveredNotifications).not.toHaveBeenCalled();
    expect(removeDeliveredNotificationsById).not.toHaveBeenCalled();
  });

  it("이번 실행에서 띄운 같은 방 배너만 지운다 — Android 는 delivered 에 extra 가 없다", async () => {
    isNativeApp.mockReturnValue(true);
    const { clearForegroundNotifications, showForegroundNotification } = await import(
      "@/shared/lib/native/localNotifications"
    );
    const show = (deepLink: string | null) =>
      showForegroundNotification({ title: "t", body: "b", deepLink, notificationId: null });

    await show("/chat/one-on-one/305/");
    await show("/chat/one-on-one/306/");
    await show("/chat/one-on-one/305/");
    await show(null);
    const ids = schedule.mock.calls.map(
      (call) => (call as unknown as [{ notifications: Array<{ id: number }> }])[0].notifications[0].id,
    );

    await clearForegroundNotifications(isRoom305);

    expect(removeDeliveredNotificationsById).toHaveBeenCalledWith({ ids: [ids[0], ids[2]] });

    // 한 번 지운 배너는 다시 고르지 않는다.
    removeDeliveredNotificationsById.mockClear();
    await clearForegroundNotifications(isRoom305);
    expect(removeDeliveredNotificationsById).not.toHaveBeenCalled();
  });

  it("iOS 는 delivered 의 extra.deepLink 로 지난 실행의 배너도 찾는다", async () => {
    isNativeApp.mockReturnValue(true);
    getDeliveredNotifications.mockResolvedValueOnce({
      notifications: [
        { id: 3050, extra: { deepLink: "/chat/one-on-one/305/" } },
        { id: 3051, extra: { deepLink: "/chat/one-on-one/306/" } },
        { id: 3052 },
      ],
    });

    const { clearForegroundNotifications } = await import(
      "@/shared/lib/native/localNotifications"
    );
    await clearForegroundNotifications(isRoom305);

    expect(removeDeliveredNotificationsById).toHaveBeenCalledWith({ ids: [3050] });
  });
});
