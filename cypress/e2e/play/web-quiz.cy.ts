const WEB_QUIZ_PATH = "**/api/v1/web-quiz/current";

/** gtag 큐에 쌓인 웹 퀴즈 이벤트([이름, 파라미터]). */
function webQuizEvents(win: Window): [string, Record<string, unknown>][] {
  const dataLayer = (win as unknown as { dataLayer?: unknown[][] }).dataLayer ?? [];
  return dataLayer
    .filter((entry) => Array.isArray(entry) && entry[0] === "event" && String(entry[1]).startsWith("web_quiz"))
    .map((entry) => [String(entry[1]), (entry[2] ?? {}) as Record<string, unknown>]);
}

function solveWithReducedMotion() {
  cy.contains("button", "시작하기").click();
  Array.from({ length: 12 }, (_, index) => index + 1).forEach((questionNumber) => {
    cy.contains("[aria-live=polite]", new RegExp(`^${questionNumber} / 12$`)).should("be.visible");
    cy.get("button[aria-pressed]").first().click();
  });
}

function visitWithReducedMotion(path: string) {
  cy.visit(path, {
    onBeforeLoad(win) {
      cy.stub(win, "matchMedia").callThrough()
        .withArgs("(prefers-reduced-motion: reduce)").returns({ matches: true });
    },
  });
}

describe("로그인 없는 웹 퀴즈", () => {
  beforeEach(() => {
    // 문항과 비율은 GET /api/v1/web-quiz/current 에서 온다(ditto-server ADR 0065).
    cy.intercept("GET", WEB_QUIZ_PATH, { fixture: "webQuiz.json" }).as("webQuiz");
  });

  it("모바일과 데스크톱에서 퀴즈 카드와 스토어 버튼의 좌우 폭을 맞춘다", () => {
    cy.visit("/download/");
    for (const width of [390, 1200]) {
      cy.viewport(width, 720);
      cy.contains("a", "App Store에서 다운로드").then(($store) => {
        const store = $store[0].getBoundingClientRect();
        cy.contains("a", "디토 질문, 먼저 풀어보기").should(($card) => {
          const card = $card[0].getBoundingClientRect();
          expect(card.left, "카드 왼쪽").to.be.closeTo(store.left, 1);
          expect(card.right, "카드 오른쪽").to.be.closeTo(store.right, 1);
          expect($card.text()).to.include("지난주 디토 유저들이 고민한 질문 12개");
        });
      });
    }
  });

  it("어느 쪽을 고르든 그 답만 남겼다가 다음 문항으로 넘어간다", () => {
    cy.visit("/play/");
    cy.contains("button", "시작하기").click();
    cy.clock(undefined, ["setTimeout", "clearTimeout"]);

    cy.contains("button", "늦잠 자기").invoke("css", "background-color").then((filledColor) => {
      cy.contains("button", "산책 나가기").should("not.have.css", "background-color", filledColor);

      cy.contains("button", "늦잠 자기").click();
      cy.contains("button", "늦잠 자기").should("have.attr", "aria-pressed", "true");
      cy.contains("button", "산책 나가기").should("have.css", "opacity", "0").and("have.attr", "aria-hidden", "true");
      cy.get('button[aria-label="이전 문항"]').should("be.disabled");
      cy.contains("button", "산책 나가기").click({ force: true });
      cy.contains("[aria-live=polite]", "1 / 12").should("be.visible");

      cy.tick(1000);
      cy.contains("[aria-live=polite]", "2 / 12").should("be.visible");
      cy.get('button[aria-label="이전 문항"]').click();
      cy.contains("button", "늦잠 자기").should("have.attr", "aria-pressed", "true");

      cy.contains("button", "산책 나가기").click();
      cy.contains("button", "산책 나가기").should("have.css", "background-color", filledColor);
      cy.contains("button", "늦잠 자기").should("have.css", "opacity", "0");
      cy.tick(1000);
      cy.contains("[aria-live=polite]", "2 / 12").should("be.visible");
    });
  });

  it("동작 줄이기 설정에서는 선택 후 바로 다음 문항으로 넘어간다", () => {
    cy.visit("/play/", {
      onBeforeLoad(win) {
        cy.stub(win, "matchMedia").callThrough()
          .withArgs("(prefers-reduced-motion: reduce)").returns({ matches: true });
      },
    });
    cy.contains("button", "시작하기").click();
    cy.clock(undefined, ["setTimeout", "clearTimeout"]);
    cy.contains("button", "늦잠 자기").click();
    cy.contains("[aria-live=polite]", "2 / 12").should("be.visible");
  });

  it("다운로드 안내에서 퀴즈를 풀고, 답을 바꿔 결과·공유·스토어를 확인한다", () => {
    const apiCalls: string[] = [];
    const writeClipboard = cy.stub().resolves().as("writeClipboard");
    const systemShare = cy.stub().resolves().as("systemShare");
    const kakaoSdkShare = cy.stub().as("kakaoSdkShare");
    const shareText = "나와 10개 이상 같은 답을 한 사람을 만날 확률은 1.7%였어. 너는 몇 %일까?";
    const shareUrl = "https://ditto.pics/play?utm_source=share";
    cy.intercept("GET", "https://t1.kakaocdn.net/**", {
      headers: { "content-type": "application/javascript" },
      body: "",
    });
    // 웹 퀴즈 조회만 픽스처(beforeEach)로 넘기고, 나머지 API 호출은 기록한 뒤 막는다.
    cy.intercept("**/api/v1/**", (req) => {
      apiCalls.push(`${req.method} ${new URL(req.url).pathname}`);
      if (!req.url.includes("/api/v1/web-quiz/current")) req.reply({ success: true, data: null });
    });

    cy.visit("/download/", {
      onBeforeLoad(win) {
        Object.defineProperty(win.navigator, "clipboard", { value: { writeText: writeClipboard } });
      },
    });
    cy.contains("a", "디토 질문, 먼저 풀어보기").click();
    cy.location("pathname").should("eq", "/play/");
    cy.contains("button", "시작하기").click();
    cy.contains("h1", "쉬는 날 아침에 하고 싶은 일은?").should("be.focused");
    cy.contains("button", "늦잠 자기").click();
    cy.contains("[aria-live=polite]", "2 / 12").should("be.visible");
    cy.get('button[aria-label="이전 문항"]').click();
    cy.contains("button", "늦잠 자기").should("have.attr", "aria-pressed", "true");
    cy.contains("button", "산책 나가기").click();

    const revealedPercentages: string[] = [];
    cy.window().then((win) => {
      const observer = new win.MutationObserver(() => {
        const percent = win.document.querySelector("main output")?.textContent;
        if (!percent || revealedPercentages.at(-1) === percent) return;
        revealedPercentages.push(percent);
        if (percent === "1.7%") observer.disconnect();
      });
      observer.observe(win.document.body, { childList: true, subtree: true, characterData: true });
    });

    Array.from({ length: 11 }, (_, index) => index + 2).forEach((questionNumber) => {
      cy.contains("[aria-live=polite]", new RegExp(`^${questionNumber} / 12$`)).should("be.visible");
      cy.get("button[aria-pressed]").first().click();
    });

    // 확률은 바로 보이고, 줄글이 다 올라오기 전에는 버튼을 누를 수 없다.
    cy.contains("h1", "나와 10개 이상 같은 답을 한 사람을").should("be.visible");
    cy.contains("button", /^네$/).closest("[inert]").should("exist");
    cy.get("main output").should("have.text", "1.7%");
    cy.then(() => {
      expect(revealedPercentages[0]).to.equal("0.0%");
      expect(revealedPercentages.length).to.be.greaterThan(2);
    });
    cy.contains("100명 중 2명꼴이에요").should("be.visible");
    cy.contains("button", /^네$/).closest("[inert]").should("exist");

    // 화면을 누르면 남은 줄글을 건너뛴다.
    cy.contains("h1", "나와 10개 이상 같은 답을 한 사람을").click();
    cy.contains("button", /^네$/).closest("[inert]").should("not.exist");
    cy.contains("단순한 우연일까요, 가치관의 일치일까요?").should("be.visible");
    cy.contains("나와 같은 사람들, 만나볼까요?").should("be.visible");
    cy.contains("summary", "질문별로 보기").click();
    cy.get("details li").should("have.length", 12);
    cy.get("details li").first().within(() => {
      cy.contains("산책 나가기").should("be.visible");
      cy.contains("40%").should("be.visible");
    });
    cy.contains("summary", "질문별로 보기 접기").should("be.visible");

    cy.contains("button", "친구에게만 공유할래요").click();
    cy.contains("링크 공유하기").should("be.visible");
    cy.contains("친구에게 이렇게 보내져요").parent().within(() => {
      cy.contains(shareText).should("be.visible");
      cy.contains("ditto.pics/play").should("be.visible");
    });

    cy.contains("button", "링크 복사").click();
    cy.get("@writeClipboard").should("have.been.calledOnceWith", shareUrl);
    cy.contains("링크를 복사했어요.").should("be.visible");

    // 카카오톡은 SDK 메시지가 아니라 링크 자체를 보낸다 — 디토 앱이 깔린 사람도 브라우저로 /play 를 연다.
    // 공유 시트가 없는 브라우저에서는 문구와 링크를 복사해 붙여 넣게 한다.
    cy.window().then((win) => {
      Object.defineProperty(win.navigator, "share", { configurable: true, value: undefined });
      Object.defineProperty(win, "Kakao", {
        configurable: true,
        value: { isInitialized: () => true, Share: { sendDefault: kakaoSdkShare } },
      });
    });
    cy.get('button[aria-label="카카오톡으로 공유"]').click();
    cy.get("@writeClipboard").should("have.been.calledWith", `${shareText}\n${shareUrl}`);
    cy.contains("공유 문구를 복사했어요. 카카오톡에 붙여 넣어 주세요.").should("be.visible");

    // 공유 시트가 있으면 문구와 /play 링크를 넘긴다.
    cy.window().then((win) => {
      Object.defineProperty(win.navigator, "share", { configurable: true, value: systemShare });
    });
    cy.get('button[aria-label="카카오톡으로 공유"]').click();
    cy.get("@systemShare").should("have.been.calledOnceWith", { text: shareText, url: shareUrl });
    cy.get("@kakaoSdkShare").should("not.have.been.called");

    // 인스타그램은 문구를 복사하고 DM 받은편지함을 새 창으로 연다.
    cy.get('a[aria-label="인스타그램 DM으로 공유"]')
      .should("have.attr", "href", "https://www.instagram.com/direct/inbox/")
      .and("have.attr", "target", "_blank")
      .then(($link) => $link[0].addEventListener("click", (event) => event.preventDefault()));
    cy.get("@writeClipboard").invoke("resetHistory");
    cy.get('a[aria-label="인스타그램 DM으로 공유"]').click();
    cy.get("@writeClipboard").should("have.been.calledOnceWith", `${shareText}\n${shareUrl}`);
    cy.contains("공유 문구를 복사했어요. 인스타그램 DM에 붙여 넣어 주세요.").should("be.visible");

    cy.get('a[aria-label="X에 공유"]').invoke("attr", "href").then((href) => {
      const shareLink = new URL(href ?? "");
      expect(shareLink.searchParams.get("url")).to.equal(shareUrl);
      // X 는 확률이 아니라 정해진 한 줄을 올린다.
      expect(shareLink.searchParams.get("text")).to.equal("12개의 선택, 하나의 만남");
    });
    cy.get('button[aria-label="닫기"]').click();
    cy.contains("button", /^네$/).click();
    cy.contains("a", "App Store에서 다운로드").should("have.attr", "href").and("include", "apps.apple.com");
    cy.contains("a", "Google Play에서 다운로드").should("have.attr", "href").and("include", "id=pics.ditto.app");
    cy.contains("a", "Google Play에서 다운로드")
      .then(($link) => $link[0].addEventListener("click", (event) => event.preventDefault()))
      .click();

    // 한 번 본 결과는 다운로드 안내에서 돌아와도 연출 없이 바로 보인다.
    cy.get('button[aria-label="뒤로"]').click();
    cy.get("main output").should("have.text", "1.7%");
    cy.contains("단순한 우연일까요, 가치관의 일치일까요?").should("have.css", "animation-name", "none");
    cy.contains("button", /^네$/).should("be.visible").closest("[inert]").should("not.exist");
    // GA: 퍼널 단계와 채널은 남기되, 고른 답과 확률은 싣지 않는다.
    cy.window().then((win) => {
      const events = webQuizEvents(win);
      expect(events.map(([name]) => name)).to.include.members([
        "web_quiz_entry_click",
        "web_quiz_start",
        "web_quiz_complete",
        "web_quiz_result_click",
        "web_quiz_share",
        "web_quiz_store_click",
      ]);
      expect(events.filter(([name]) => name === "web_quiz_share").map(([, params]) => params)).to.deep.include.members([
        { channel: "link", outcome: "copied" },
        { channel: "kakao", outcome: "copied" },
        { channel: "kakao", outcome: "opened" },
        { channel: "instagram", outcome: "copied" },
      ]);
      expect(events).to.deep.include(["web_quiz_store_click", { store: "google_play" }]);
      const serialized = JSON.stringify(events);
      expect(serialized).not.to.contain("산책 나가기").and.not.to.contain("1.7");
    });

    // 웹 답변은 서버로 가지 않는다. 문항 조회가 전부다(개발 모드 StrictMode 는 마운트 때 두 번 부른다).
    cy.then(() => expect([...new Set(apiCalls)]).to.deep.equal(["GET /api/v1/web-quiz/current"]));
  });

  it("다운로드 안내는 기기 시계가 아니라 서버 시각(KST) 요일로 문구를 고르고, 탭으로 돌아오면 다시 잰다", () => {
    // 기기 시계는 2026-12-24(목) 12:00 KST 로 둔다. 서버는 2026-12-23(수) 23:30 KST 라고 답한다(픽스처).
    const deviceStart = Date.UTC(2026, 11, 24, 3, 0);
    cy.clock(deviceStart, ["Date"]);
    visitWithReducedMotion("/play/");
    solveWithReducedMotion();
    cy.contains("button", /^네$/).click();
    cy.contains("h1", "이번 주 질문 12개가 열려 있어요").should("be.visible");

    // 한 시간 뒤 서버 기준 목요일 00:30 — 정규 기간이 끝났다.
    cy.clock().then((clock) => clock.setSystemTime(deviceStart + 60 * 60 * 1000));
    cy.document().trigger("visibilitychange");
    cy.contains("h1", "다음 질문은 월요일에 열려요").should("be.visible");
  });

  it("공개할 질문이 없으면 시작 대신 안내를 보여 준다", () => {
    cy.intercept("GET", WEB_QUIZ_PATH, {
      body: { success: true, data: { serverTime: "2026-12-21T09:00:00", quizSet: null }, error: null },
    });
    cy.visit("/play/");
    cy.contains("지금은 풀어볼 질문이 없어요.").should("be.visible");
    cy.contains("button", "시작하기").should("not.exist");
    cy.contains("a", "디토 앱 알아보기").should("have.attr", "href", "/download/");
  });

  it("질문을 불러오지 못하면 다시 시도할 수 있다", () => {
    let failing = true;
    cy.intercept("GET", WEB_QUIZ_PATH, (req) => {
      if (failing) {
        req.reply({ statusCode: 503, body: { success: false, data: null, error: { code: "0001", message: "일시 오류" } } });
      } else {
        req.reply({ fixture: "webQuiz.json" });
      }
    });
    cy.visit("/play/");
    cy.contains("질문을 불러오지 못했어요.").should("be.visible");
    cy.then(() => {
      failing = false;
    });
    cy.contains("button", "다시 시도").click();
    cy.contains("button", "시작하기").should("be.enabled").click();
    cy.contains("h1", "쉬는 날 아침에 하고 싶은 일은?").should("be.visible");
  });

  it("로그인 없이 공유 링크로 직접 들어갈 수 있다", () => {
    cy.visit("/play/?utm_source=share");
    cy.location("pathname").should("eq", "/play/");
    cy.contains("지난주 디토 유저들이 답한 질문 12개.").should("be.visible");
    cy.contains("button", "시작하기").should("be.visible");
  });

  it("공유 링크 미리보기는 웹 퀴즈 제목·설명·이미지를 쓴다", () => {
    const meta = (selector: string) => cy.get(`head ${selector}`).should("have.attr", "content");
    cy.visit("/play/?utm_source=share");
    cy.title().should("eq", "디토 질문, 먼저 풀어보기");
    meta('meta[property="og:title"]').and("eq", "디토 질문, 먼저 풀어보기");
    meta('meta[property="og:description"]').and("eq", "지난주 디토 유저들이 답한 질문 12개. 나와 같은 답을 한 사람, 얼마나 될까요?");
    meta('meta[property="og:url"]').and("eq", "https://ditto.pics/play/");
    meta('meta[property="og:image"]').and("eq", "https://ditto.pics/assets/og/web-quiz.png");
    meta('meta[property="og:image:width"]').and("eq", "1200");
    meta('meta[name="twitter:card"]').and("eq", "summary_large_image");
    meta('meta[name="twitter:image"]').and("eq", "https://ditto.pics/assets/og/web-quiz.png");
    cy.get('head link[rel="canonical"]').should("have.attr", "href", "https://ditto.pics/play/");
    cy.get("head").find('meta[name="robots"]').should("not.exist");
    cy.request("/assets/og/web-quiz.png").its("headers.content-type").should("include", "image/png");
  });

  it("그 밖의 경로는 다운로드 안내 문구와 기본 이미지로 미리보기를 만든다", () => {
    cy.visit("/download/");
    cy.title().should("eq", "ditto — 퀴즈로 만나는 새로운 인연");
    cy.get('head meta[name="description"]')
      .should("have.attr", "content", "매주 12개의 질문에 답하면, 나와 같은 답을 고른 사람과 대화가 시작돼요.");
    cy.get('head meta[property="og:image"]').should("have.attr", "content", "https://ditto.pics/assets/og/ditto.png");
    cy.get('head meta[property="og:url"]').should("not.exist");
    cy.request("/assets/og/ditto.png").its("headers.content-type").should("include", "image/png");
  });
});
