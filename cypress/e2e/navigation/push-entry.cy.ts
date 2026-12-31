/**
 * 알림을 눌러 들어온 화면에서 첫 화면(루트)까지 되돌아가는 흐름.
 *
 * iOS 앱인 것처럼 띄우고, 알림 탭은 플러그인이 등록한 리스너를 직접 부른다.
 */

/** 만료가 먼 토큰. 홈이 진입 검증(refresh)을 건너뛴다. */
const MEMBER_1_TOKEN = `e30.${btoa(JSON.stringify({ sub: "1", exp: 4102444800 }))}.test`;

type TapEvent = { notification: { data: Record<string, string> } };
type TapListener = (event: TapEvent) => void;

/** 플러그인 메서드별 대답. 없는 것은 빈 객체다. */
const NATIVE_REPLIES: Record<string, object> = {
  checkPermissions: { receive: "granted", display: "granted" },
  requestPermissions: { receive: "granted", display: "granted" },
  getToken: { token: "device-token" },
  getDeliveredNotifications: { notifications: [] },
};

/** iOS 웹뷰가 주입하는 브리지를 흉내 낸다. FirebaseMessaging 만 앱에 있는 것으로 둔다. */
function pretendIosApp(win: Cypress.AUTWindow, onTapListener: (listener: TapListener) => void) {
  const promiseMethods = [...Object.keys(NATIVE_REPLIES), "removeDeliveredNotifications", "removeListener"];
  Object.assign(win, {
    webkit: { messageHandlers: { bridge: { postMessage: () => undefined } } },
    Capacitor: {
      PluginHeaders: [
        {
          name: "FirebaseMessaging",
          methods: [
            ...promiseMethods.map((name) => ({ name, rtype: "promise" })),
            { name: "addListener", rtype: "callback" },
          ],
        },
      ],
      nativePromise: async (_plugin: string, method: string) => NATIVE_REPLIES[method] ?? {},
      nativeCallback: (_plugin: string, _method: string, options: { eventName: string }, listener: TapListener) => {
        if (options.eventName === "notificationActionPerformed") onTapListener(listener);
        return "callback-id";
      },
    },
  });
}

describe("알림으로 들어온 화면", () => {
  it("첫 화면까지 되돌아가면 로그인 화면에 멈추지 않고 홈으로 간다", () => {
    let tap: TapListener | null = null;
    cy.clockPeriod("CHATTING");
    cy.mockApi();
    cy.visit("/", { onBeforeLoad: (win) => pretendIosApp(win, (listener) => { tap = listener; }) });

    // 로그인 직후처럼 토큰을 저장하면서 바로 홈으로 간다. 루트가 히스토리에 남고 루트 검증은 돌지 않는다.
    cy.contains("카카오로 계속하기", { timeout: 8000 }).should("be.visible");
    cy.window().then((win) => {
      win.localStorage.setItem("accessToken", MEMBER_1_TOKEN);
      (win as unknown as { next: { router: { push: (path: string) => void } } }).next.router.push("/home");
    });
    cy.location("pathname", { timeout: 6000 }).should("match", /^\/home\/?$/);

    cy.wrap(null).should(() => expect(tap).to.not.equal(null));
    cy.then(() => tap?.({ notification: { data: { deepLink: "/chat/group/3/" } } }));
    cy.location("pathname", { timeout: 6000 }).should("match", /^\/chat\/group\/3\/?$/);
    cy.contains("주말 취미 퀴즈", { timeout: 8000 }).should("be.visible");

    cy.get('img[alt="뒤로가기"]').first().click();
    cy.location("pathname", { timeout: 6000 }).should("match", /^\/home\/?$/);

    // 방에 가기 전 홈과 방 대신 바꿔 간 홈, 두 칸을 지나야 첫 화면이다.
    const visited: string[] = [];
    cy.window().then((win) => {
      win.addEventListener("popstate", () => visited.push(win.location.pathname));
    });
    cy.go(-2);
    cy.wrap(visited).should("include", "/");
    cy.location("pathname", { timeout: 6000 }).should("match", /^\/home\/?$/);
  });

  it("앱이 꺼진 채 눌렀으면 첫 화면의 계정 확인이 늦게 끝나도 홈으로 덮지 않는다", () => {
    cy.clockPeriod("CHATTING");
    cy.mockApi();
    cy.fixture("system-state.json").then((data) => {
      cy.intercept("GET", "**/api/v1/system/state", { delay: 2000, body: { success: true, data } }).as("accountCheck");
    });
    cy.login({ accessToken: MEMBER_1_TOKEN });
    cy.visit("/", {
      onBeforeLoad: (win) =>
        pretendIosApp(win, (listener) => listener({ notification: { data: { deepLink: "/chat/group/3/" } } })),
    });

    cy.location("pathname", { timeout: 8000 }).should("match", /^\/chat\/group\/3\/?$/);
    cy.contains("주말 취미 퀴즈", { timeout: 8000 }).should("be.visible");
    // 첫 요청은 기간 조회, 두 번째가 첫 화면의 계정 확인이다. 홈으로 덮는다면 그 응답 직후다.
    cy.wait(["@accountCheck", "@accountCheck"]);
    cy.wait(500);
    cy.location("pathname").should("match", /^\/chat\/group\/3\/?$/);
  });
});
