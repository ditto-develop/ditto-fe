const STORED_ACCESS_TOKEN =
  "eyJhbGciOiJub25lIn0.eyJzdWIiOiJsYW5kaW5nLXNlc3Npb24ifQ.signature";

describe("landing session redirect", () => {
  beforeEach(() => {
    cy.clockPeriod("QUIZ");
  });

  it("redirects to /home when the stored session refreshes successfully", () => {
    cy.mockApi();

    cy.visit("/", {
      onBeforeLoad(win) {
        win.localStorage.setItem("accessToken", STORED_ACCESS_TOKEN);
      },
    });

    cy.location("pathname", { timeout: 6000 }).should("match", /^\/home\/?$/);
  });

  /**
   * 콜드 스타트에서 "스플래시 → 로그인 화면 → 홈"으로 깜빡이던 회귀를 막는다.
   *
   * 루트 부팅 판정은 refresh → 계정 상태 확인 → replace("/home")의 비동기 체인이라,
   * 중간에 Splash가 걷히면 그 사이 루트(로그인 버튼) 화면이 그대로 노출됐다.
   * 계정 상태 확인 응답을 늦춰 그 구간을 관찰 가능하게 만들고, 그때도 스플래시가
   * 덮여 있는지 본다.
   */
  it("keeps the splash up from launch until /home", () => {
    cy.mockApi();

    const seen = { systemState: false };
    cy.intercept("GET", "**/api/v1/system/state", (req) => {
      seen.systemState = true;
      req.on("response", (res) => res.setDelay(700));
    }).as("systemStateDelayed");

    cy.visit("/", {
      onBeforeLoad(win) {
        win.localStorage.setItem("accessToken", STORED_ACCESS_TOKEN);
      },
    });

    // 계정 상태 확인이 나간 시점 = refresh는 이미 끝났고 홈으로는 아직 못 간 구간.
    cy.wrap(seen).should("have.property", "systemState", true);
    cy.document().then((doc) => {
      expect(doc.location.pathname, "아직 루트에 있다").to.eq("/");
      expect(doc.querySelector(".splash-main"), "스플래시가 유지된다").to.not.be.null;
    });

    cy.location("pathname", { timeout: 8000 }).should("match", /^\/home\/?$/);
  });

  it("stays on landing and clears the stored access token when the server rejects refresh", () => {
    cy.mockApi();
    cy.intercept("POST", "**/auth/refresh", (req) => {
      req.reply({
        statusCode: 200,
        headers: {
          "access-control-allow-origin": req.headers.origin ?? "*",
          "access-control-allow-credentials": "true",
        },
        body: { success: false, error: { code: "2002", message: "리프레시 토큰이 만료되었습니다." } },
      });
    }).as("refreshExpired");

    cy.visit("/", {
      onBeforeLoad(win) {
        win.localStorage.setItem("accessToken", STORED_ACCESS_TOKEN);
      },
    });

    cy.contains("퀴즈로 만나는 새로운 인연", { timeout: 6000 }).should("be.visible");
    cy.location("pathname").should("eq", "/");
    cy.window().should((win) => {
      expect(win.localStorage.getItem("accessToken")).to.eq(null);
    });
  });

  /**
   * 푸시 탭 후 로그아웃 회귀(BE 위키 Frontend-App-Push-Login-Fix-Request §2).
   *
   * refresh 가 서버에 닿지 못한 것(네트워크 오류·취소·타임아웃)은 세션이 끝났다는 뜻이
   * 아니다. 예전에는 이때도 토큰을 지워 쿠키가 멀쩡한 사용자를 로그아웃시켰다.
   */
  it("keeps the stored token and continues to /home when refresh cannot reach the server", () => {
    cy.mockApi();
    cy.intercept("POST", "**/auth/refresh", { forceNetworkError: true }).as("refreshUnreachable");

    cy.visit("/", {
      onBeforeLoad(win) {
        win.localStorage.setItem("accessToken", STORED_ACCESS_TOKEN);
      },
    });

    cy.location("pathname", { timeout: 8000 }).should("match", /^\/home\/?$/);
    cy.window().should((win) => {
      expect(win.localStorage.getItem("accessToken")).to.eq(STORED_ACCESS_TOKEN);
    });
  });

  /**
   * accessToken 이 비어도 HttpOnly refresh 쿠키는 살아 있을 수 있다. 보호 경로는
   * 로그인 화면으로 보내기 전에 refresh 를 한 번 시도한다.
   */
  it("restores the session from the refresh cookie when a protected route opens without a token", () => {
    cy.mockApi();

    cy.visit("/home");

    cy.wait("@refreshToken");
    cy.location("pathname", { timeout: 8000 }).should("match", /^\/home\/?$/);
    cy.fixture("local-login.json").then((data: { accessToken: string }) => {
      cy.window().should((win) => {
        expect(win.localStorage.getItem("accessToken")).to.eq(data.accessToken);
      });
    });
  });

  it("sends a protected route without a token to the landing when the server rejects refresh", () => {
    cy.mockApi();
    cy.intercept("POST", "**/auth/refresh", (req) => {
      req.reply({
        statusCode: 200,
        headers: {
          "access-control-allow-origin": req.headers.origin ?? "*",
          "access-control-allow-credentials": "true",
        },
        body: { success: false, error: { code: "2001", message: "토큰이 없습니다." } },
      });
    }).as("refreshRejected");

    cy.visit("/home");

    cy.wait("@refreshRejected");
    cy.location("pathname", { timeout: 8000 }).should("eq", "/");
    cy.contains("퀴즈로 만나는 새로운 인연", { timeout: 6000 }).should("be.visible");
  });
});
