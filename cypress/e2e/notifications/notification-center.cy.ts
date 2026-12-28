type NotificationSeed = {
  id: number;
  type: string;
  category: "MATCHING" | "CHAT" | "SYSTEM";
  title: string;
  body: string | null;
  minutesAgo: number;
  read: boolean;
  targetId: number | null;
  /** 눌렀을 때 갈 경로. 같은 알림의 푸시 data.deepLink 와 같은 값이고, 갈 곳이 없으면 null 이다. */
  deepLink: string | null;
};

/** 라이브 계약: `{ notifications, nextCursor }` 래퍼 + readAt(null이면 안읽음) + targetId + deepLink. */
const NOTIFICATIONS: NotificationSeed[] = [
  {
    id: 1,
    type: "MATCH_RESULT",
    category: "MATCHING",
    title: "이번 주 매칭 결과가 나왔어요",
    body: "나와 답변이 비슷한 사람들을 찾았어요. 지금 확인해 보세요.",
    minutesAgo: 0,
    read: false,
    targetId: 11,
    // 그룹 주의 매칭 결과는 type 만으로는 1:1 과 구분되지 않는다 — 서버가 경로를 갈라 준다.
    deepLink: "/matching/group/",
  },
  {
    id: 2,
    type: "CHAT_MESSAGE",
    category: "CHAT",
    title: "산책러버님의 새 메시지",
    body: "주말에 시간 괜찮으세요?",
    minutesAgo: 15,
    read: false,
    targetId: 22,
    deepLink: "/chat/one-on-one/22/",
  },
  {
    id: 3,
    type: "GROUP_FORMED",
    category: "MATCHING",
    title: "그룹이 구성됐어요",
    body: "같은 취미, 취향 그룹에 5명이 모였어요.",
    minutesAgo: 60,
    read: false,
    targetId: 3,
    deepLink: "/chat/group/3/",
  },
  {
    id: 4,
    type: "REVIEW_REQUEST",
    category: "SYSTEM",
    title: "이번 만남은 어떠셨나요?",
    body: "댕이누나님과의 만남을 평가해주세요.",
    minutesAgo: 720,
    read: true,
    // 그룹 방을 나간 사람의 평가 요청. 나간 방은 내 방 목록에 없지만 평가 화면으로 간다.
    targetId: 305,
    deepLink: "/chat/group/305/rate/",
  },
  {
    id: 7,
    type: "CHAT_ENDING_SOON",
    category: "CHAT",
    title: "채팅이 6시간 후 종료돼요",
    body: "아직 나누고 싶은 이야기가 있다면 지금 해보는 건 어때요?",
    minutesAgo: 10080,
    read: true,
    targetId: 22,
    deepLink: "/chat/one-on-one/22/",
  },
  {
    // 서버 enum은 늘어난다. 모르는 type도 기본 아이콘으로 반드시 그려야 한다.
    id: 8,
    type: "SOME_FUTURE_TYPE",
    category: "SYSTEM",
    title: "아직 모르는 종류의 알림",
    body: null,
    minutesAgo: 30,
    read: true,
    targetId: null,
    deepLink: null,
  },
  {
    // 예전 type 매핑에 없어 눌러도 움직이지 않던 유형. 이제는 deepLink 로 간다.
    id: 9,
    type: "MATCH_REQUESTED",
    category: "MATCHING",
    title: "새 대화 신청이 왔어요",
    body: "소개 노트를 확인하고 대화를 수락해 보세요.",
    minutesAgo: 45,
    read: true,
    targetId: 41,
    deepLink: "/matching/",
  },
  {
    // 어드민 공지가 실은 노션 공지사항 글. 앱 라우터가 아니라 앱 밖 브라우저로 연다.
    id: 10,
    type: "SYSTEM_NOTICE",
    category: "SYSTEM",
    title: "새 공지가 올라왔어요",
    body: null,
    minutesAgo: 50,
    read: true,
    targetId: 7,
    deepLink: "https://absorbed-platypus-f50.notion.site/notice",
  },
];

const BELL_BADGE = '[data-testid="notification-bell-badge"]';
const NEW_DOT = '[aria-label="새 알림"]';

/** 서버 시각 포맷은 ISO가 아니라 `yyyy-MM-dd HH:mm:ss`다. */
function toServerDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** `arriving` 은 앱이 목록을 받고 모두 읽음을 보내는 사이에 생긴 알림이다. */
function mockNotificationsApi(
  initialSeed: NotificationSeed[] = NOTIFICATIONS,
  arriving: NotificationSeed[] = [],
) {
  let seed = initialSeed;
  const readIds = new Set(seed.filter((item) => item.read).map((item) => item.id));

  cy.intercept("GET", "**/api/**/notifications?*", (req) => {
    const now = Date.now();
    const category = new URL(req.url).searchParams.get("category");
    const visible = category ? seed.filter((item) => item.category === category) : seed;

    req.reply({
      success: true,
      data: {
        notifications: visible.map(({ minutesAgo, read, ...rest }) => ({
          ...rest,
          createdAt: toServerDateTime(now - minutesAgo * 60 * 1000),
          readAt: readIds.has(rest.id) ? toServerDateTime(now) : null,
        })),
        nextCursor: null,
      },
    });
  }).as("getNotifications");

  cy.intercept("GET", "**/api/**/notifications/unread-count", (req) => {
    req.reply({
      success: true,
      data: { count: seed.filter((item) => !readIds.has(item.id)).length },
    });
  }).as("getUnreadCount");

  cy.intercept("PUT", "**/api/**/notifications/read-all*", (req) => {
    const upToId = Number(new URL(req.url).searchParams.get("upToId") ?? Infinity);
    seed = [...arriving, ...initialSeed];
    const newlyRead = seed.filter((item) => item.id <= upToId && !readIds.has(item.id));
    newlyRead.forEach((item) => readIds.add(item.id));
    req.reply({ success: true, data: { readCount: newlyRead.length } });
  }).as("readAllNotifications");

  cy.intercept("PUT", "**/api/**/notifications/*/read", (req) => {
    req.reply({ success: true, data: {} });
  }).as("readNotification");
}

describe("notification center", () => {
  // 이 화면은 주차 기간(period)에 의존하지 않는다. cy.clock으로 Date를 고정하면
  // 앱의 '지금'과 인터셉트가 만드는 createdAt의 기준 시각이 어긋나므로 쓰지 않는다.
  beforeEach(() => {
    cy.mockApi();
    cy.login();
  });

  it("opens from the home bell and groups notifications by 오늘 / 지난 소식", () => {
    mockNotificationsApi();
    cy.visit("/home");

    cy.get('button[aria-label^="알림"]', { timeout: 6000 }).click();
    cy.location("pathname").should("include", "/notifications");
    cy.wait("@getNotifications");

    cy.contains("알림").should("be.visible");
    cy.contains("오늘").should("be.visible");
    cy.contains("지난 소식").should("be.visible");

    // 24시간 이내는 '오늘', 그 밖은 '지난 소식'
    cy.contains("이번 주 매칭 결과가 나왔어요").should("be.visible");
    cy.contains("채팅이 6시간 후 종료돼요").should("be.visible");

    // 모르는 type도 사라지지 않고 그려진다
    cy.contains("아직 모르는 종류의 알림").should("be.visible");

    // 상대 시간 표기 규칙(Figma 2508:32126)
    cy.contains("방금 전").should("be.visible");
    cy.contains("15분 전").should("be.visible");
    cy.contains("1시간 전").should("be.visible");
    cy.contains("12시간 전").should("be.visible");
    cy.contains("7일 전").should("be.visible");
  });

  /** 벨 숫자는 서버의 안 읽은 알림 수다. 알림 센터를 열면 모두 읽음이 되어 사라진다. */
  it("shows the unread count on the home bell until the center is opened", () => {
    mockNotificationsApi();
    cy.visit("/home");

    cy.get(BELL_BADGE, { timeout: 6000 }).should("be.visible").and("have.text", "3");
    cy.get('button[aria-label="알림, 안 읽은 알림 3개"]').click();
    cy.location("pathname").should("include", "/notifications");
    // 알림 센터에 있는 동안에도 앱 아이콘 숫자가 내려가도록 읽음 처리 뒤 다시 센다.
    cy.wait("@readAllNotifications").then(({ request }) => {
      cy.get("@getUnreadCount.all").should((calls: unknown) => {
        const last = (calls as { response?: { body: { data: { count: number } } } }[]).at(-1);
        expect(last?.response?.body.data.count, `${request.method} 뒤 다시 센 수`).to.equal(0);
      });
    });

    cy.go("back");
    cy.get('button[aria-label="알림"]', { timeout: 6000 }).should("be.visible");
    cy.get(BELL_BADGE).should("not.exist");

    // 그 뒤에 새 알림이 오면 그 수만 뜬다.
    mockNotificationsApi([
      { ...NOTIFICATIONS[1], id: 11, body: "내일 봬요!", minutesAgo: 0 },
      ...NOTIFICATIONS.map((item) => ({ ...item, read: true })),
    ]);
    cy.reload();
    cy.get(BELL_BADGE, { timeout: 6000 }).should("have.text", "1");
  });

  it("caps the bell count at 99+ inside the screen", () => {
    mockNotificationsApi();
    cy.intercept("GET", "**/api/**/notifications/unread-count", {
      success: true,
      data: { count: 120 },
    });
    cy.visit("/home");

    cy.get(BELL_BADGE, { timeout: 6000 })
      .should("have.text", "99+")
      .then(($badge) => {
        const { right } = $badge[0].getBoundingClientRect();
        expect(right).to.be.at.most(Cypress.config("viewportWidth"));
      });
  });

  it("marks the rows that are new to this visit, even after switching chips", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@readAllNotifications");

    cy.get(NEW_DOT).should("have.length", 3);
    cy.contains("button", "모두 읽음").should("not.exist");

    // 이제 서버는 모두 읽음으로 답하지만 이번 방문에 새로 본 알림 표시는 남는다.
    cy.contains('[role="tab"]', "매칭").click();
    cy.contains("산책러버님의 새 메시지").should("not.exist");
    cy.get(NEW_DOT).should("have.length", 2);
    cy.contains('[role="tab"]', "전체").click();
    cy.contains("산책러버님의 새 메시지").should("be.visible");
    cy.get(NEW_DOT).should("have.length", 3);

    // 못 본 알림이 있을 수 있는 다른 칩에서는 모두 읽음을 보내지 않는다(전체로 두 번 열었다).
    cy.get("@readAllNotifications.all").should("have.length", 2);

    // 나갔다 다시 들어오면 새 알림이 없다.
    cy.reload();
    cy.contains("산책러버님의 새 메시지").should("be.visible");
    cy.get(NEW_DOT).should("not.exist");
  });

  it("clears only the dot of the tapped row", () => {
    mockNotificationsApi(
      NOTIFICATIONS.map((item) => (item.id === 8 ? { ...item, read: false } : item)),
    );
    cy.visit("/notifications");
    cy.wait("@readAllNotifications");
    cy.get(NEW_DOT).should("have.length", 4);

    cy.contains("button", "아직 모르는 종류의 알림").click();
    cy.contains("button", "아직 모르는 종류의 알림").find(NEW_DOT).should("not.exist");
    cy.get(NEW_DOT).should("have.length", 3);
  });

  [
    { signal: "a push arrives", fire: (win: Window) => win.dispatchEvent(new Event("ditto:push-received")) },
    {
      signal: "the app comes back",
      fire: (win: Window) => win.document.dispatchEvent(new Event("visibilitychange")),
    },
  ].forEach(({ signal, fire }) => {
    it(`shows and reads a new notification when ${signal} while the center is open`, () => {
      mockNotificationsApi(NOTIFICATIONS.map((item) => ({ ...item, read: true })));
      cy.visit("/notifications");
      cy.wait("@readAllNotifications");
      cy.get(NEW_DOT).should("not.exist");

      mockNotificationsApi([
        { ...NOTIFICATIONS[1], id: 11, title: "새로 온 메시지", minutesAgo: 0 },
        ...NOTIFICATIONS.map((item) => ({ ...item, read: true })),
      ]);
      cy.window().then(fire);

      cy.wait("@readAllNotifications");
      cy.contains("button", "새로 온 메시지").find(NEW_DOT).should("be.visible");
      cy.get(NEW_DOT).should("have.length", 1);
    });
  });

  it("keeps a notification unread when it arrives after the list was loaded", () => {
    const arrivedLater = { ...NOTIFICATIONS[1], id: 11, title: "방금 온 메시지", minutesAgo: 0 };
    mockNotificationsApi(NOTIFICATIONS, [arrivedLater]);
    cy.visit("/home");
    cy.get('button[aria-label="알림, 안 읽은 알림 3개"]', { timeout: 6000 }).click();
    cy.wait("@readAllNotifications");
    cy.contains("방금 온 메시지").should("not.exist");

    // 못 본 알림이라 벨에 남고, 다시 들어가면 새 알림으로 보인다.
    cy.go("back");
    cy.get('button[aria-label="알림, 안 읽은 알림 1개"]', { timeout: 6000 }).click();
    cy.contains("button", "방금 온 메시지").find(NEW_DOT).should("be.visible");
    cy.get(NEW_DOT).should("have.length", 1);
  });

  it("does not send read-all when there is no notification", () => {
    mockNotificationsApi([]);
    cy.visit("/notifications");

    cy.wait("@getNotifications");
    cy.contains("새로운 알림이 없어요").should("be.visible");
    cy.get("@readAllNotifications.all").should("have.length", 0);
  });

  it("keeps the current list when refreshing on resume fails", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@readAllNotifications");

    cy.intercept("GET", "**/api/**/notifications?*", { statusCode: 500, body: {} }).as("failedList");
    cy.window().then((win) => win.document.dispatchEvent(new Event("visibilitychange")));
    cy.wait("@failedList");

    cy.contains("산책러버님의 새 메시지").should("be.visible");
    cy.contains("알림을 불러오지 못했어요.").should("not.exist");
  });

  it("shows the error, not the empty state, when clearing all fails offline", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@readAllNotifications");

    cy.intercept("DELETE", "**/api/**/notifications", { statusCode: 500, body: {} });
    cy.intercept("GET", "**/api/**/notifications?*", { statusCode: 500, body: {}, delay: 1000 });
    cy.contains("button", "전체 지우기").click();
    cy.contains("button", "모두 지우기").click();

    cy.contains("알림을 불러오는 중...").should("be.visible");
    cy.contains("새로운 알림이 없어요").should("not.exist");
    cy.contains("알림을 불러오지 못했어요.").should("be.visible");
  });

  it("clears the bell count when the session ends", () => {
    mockNotificationsApi();
    cy.visit("/home");
    cy.get(BELL_BADGE, { timeout: 6000 }).should("have.text", "3");

    cy.contains("nav a, nav button", "프로필").click();
    cy.get('[aria-label="설정"]').click();
    cy.contains("button", "로그아웃").click();
    cy.contains("button", "확인").click();
    cy.location("pathname").should("eq", "/");

    // 다음 계정의 첫 조회가 실패해도 앞 계정의 숫자가 보이면 안 된다.
    cy.intercept("GET", "**/api/**/notifications/unread-count", { statusCode: 500, body: {} }).as(
      "failedCount",
    );
    cy.login();
    cy.window().then((win) => {
      (win as unknown as { next: { router: { push: (href: string) => void } } }).next.router.push("/home");
    });
    cy.wait("@failedCount");
    cy.get('button[aria-label="알림"]').should("be.visible");
    cy.get(BELL_BADGE).should("not.exist");
  });

  it("keeps everything unread when the list fails to load", () => {
    mockNotificationsApi();
    cy.intercept("GET", "**/api/**/notifications?*", { statusCode: 500, body: {} });
    cy.visit("/notifications");

    cy.contains("알림을 불러오지 못했어요.").should("be.visible");
    cy.get("@readAllNotifications.all").should("have.length", 0);
  });

  it("filters by category chips (서버 category 파라미터)", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    // dev의 StrictMode가 최초 요청을 두 번 쏘므로 요청 순서에 기대지 않는다.
    // 화면 결과로 확인하고, category 파라미터는 '보낸 적이 있는지'로 본다.
    const shouldHaveRequested = (category: string) =>
      cy
        .get("@getNotifications.all")
        .should((calls: unknown) =>
          expect(
            (calls as { request: { url: string } }[]).some((call) =>
              call.request.url.includes(`category=${category}`),
            ),
            `category=${category} 요청`,
          ).to.equal(true),
        );

    cy.contains('[role="tab"]', "매칭").click();
    cy.contains("이번 주 매칭 결과가 나왔어요").should("be.visible");
    cy.contains("그룹이 구성됐어요").should("be.visible");
    cy.contains("산책러버님의 새 메시지").should("not.exist");
    shouldHaveRequested("MATCHING");

    cy.contains('[role="tab"]', "대화").click();
    cy.contains("산책러버님의 새 메시지").should("be.visible");
    cy.contains("이번 주 매칭 결과가 나왔어요").should("not.exist");
    shouldHaveRequested("CHAT");

    cy.contains('[role="tab"]', "전체").click();
    cy.contains("이번 주 매칭 결과가 나왔어요").should("be.visible");
    cy.contains("산책러버님의 새 메시지").should("be.visible");
  });

  // 이동은 type 이 아니라 서버가 준 deepLink 가 정한다(BE 위키 Frontend-DeepLink-Guide).
  it("marks a single notification read (PUT) and follows its deepLink", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    cy.contains("이번 주 매칭 결과가 나왔어요").click();
    cy.wait("@readNotification");
    cy.location("pathname").should("match", /^\/matching\/group\/?$/);
  });

  it("opens the review of a group room I already left", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    cy.contains("이번 만남은 어떠셨나요?").click();
    cy.location("pathname").should("match", /^\/chat\/group\/305\/rate\/?$/);
  });

  it("follows the deepLink of a type the app does not map", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    cy.contains("새 대화 신청이 왔어요").click();
    cy.location("pathname").should("match", /^\/matching\/?$/);
  });

  it("opens an external https deepLink outside the app router", () => {
    mockNotificationsApi();
    cy.visit("/notifications", {
      onBeforeLoad(win) {
        cy.stub(win, "open").as("windowOpen");
      },
    });
    cy.wait("@getNotifications");

    cy.contains("새 공지가 올라왔어요").click();
    cy.get("@windowOpen").should(
      "have.been.calledWith",
      "https://absorbed-platypus-f50.notion.site/notice",
      "_blank",
      "noopener,noreferrer",
    );
    cy.location("pathname").should("match", /^\/notifications\/?$/);
  });

  it("stays when the notification has no deepLink", () => {
    mockNotificationsApi();
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    cy.contains("아직 모르는 종류의 알림").click();
    cy.location("pathname").should("match", /^\/notifications\/?$/);
  });

  /**
   * 옆으로 밀어 지우기. 서버(`DELETE /notifications/{id}`, 계정 단위)에 기록한다. 기기 로컬 숨김은
   * DB 초기화로 id 가 겹치자 새 알림까지 가려서 없앴다(2026-10-27).
   */
  it("옆으로 밀어 알림 하나를 지운다", () => {
    mockNotificationsApi();
    cy.intercept("DELETE", /\/api\/v1\/notifications\/\d+$/, {
      statusCode: 200,
      body: { success: true, data: { deletedCount: 1 }, error: null },
    }).as("deleteNotification");
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    const swipeOpen = (selector: string) =>
      cy
        .contains(selector)
        .trigger("pointerdown", { clientX: 320, clientY: 120, pointerId: 1 })
        .trigger("pointermove", { clientX: 200, clientY: 120, pointerId: 1 })
        .trigger("pointerup", { clientX: 200, clientY: 120, pointerId: 1 });

    swipeOpen("이번 주 매칭 결과가 나왔어요");
    cy.get('[aria-label="알림 삭제: 이번 주 매칭 결과가 나왔어요"]').click();

    cy.wait("@deleteNotification");
    cy.contains("이번 주 매칭 결과가 나왔어요").should("not.exist");
    // 다른 알림은 그대로 남는다.
    cy.contains("산책러버님의 새 메시지").should("be.visible");
  });

  it("전체 지우기로 목록을 비운다", () => {
    mockNotificationsApi();
    cy.intercept("DELETE", /\/api\/v1\/notifications(\?.*)?$/, {
      statusCode: 200,
      body: { success: true, data: { deletedCount: 3 }, error: null },
    }).as("deleteAllNotifications");
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    cy.contains("button", "전체 지우기").click();
    cy.contains("알림을 모두 지울까요?").should("be.visible");
    cy.contains("button", "모두 지우기").click();

    // '전체' 탭이라 카테고리 없이 지운다.
    cy.wait("@deleteAllNotifications").its("request.url").should("match", /\/notifications$/);
    cy.contains("새로운 알림이 없어요").should("be.visible");
    cy.contains("button", "전체 지우기").should("be.disabled");
  });

  it("shows the empty state when there is no notification", () => {
    mockNotificationsApi([]);
    cy.visit("/notifications");
    cy.wait("@getNotifications");

    cy.contains("새로운 알림이 없어요").should("be.visible");
    cy.contains("중요한 소식이 오면 알려드릴게요.").should("be.visible");
  });
});
