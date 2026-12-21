/**
 * 홈 이벤트 팝업(2026 연말 이벤트, 12.22–1.3 KST).
 *
 * 앱 세션당 한 번 뜬다. [닫기]는 이번 세션만 닫아 앱을 다시 켜면 또 뜨고, [이벤트 참여하기]·[다시 보지 않기]는
 * 이벤트가 끝날 때까지 이 기기에서 띄우지 않는다. 미평가 유도 모달이 있으면 그게 먼저고, 닫힌 뒤에 뜬다.
 * 기간 밖에는 뜨지 않는다.
 */
const FORM_URL = "https://forms.gle/pRrR8PLXEvHiBEzE9";
/** 이벤트 기간 안의 수요일 정오(KST). */
const IN_EVENT = Date.parse("2026-12-23T03:00:00Z");

function eventNames(win: Window): string[] {
  const dataLayer = (win as unknown as { dataLayer?: unknown[][] }).dataLayer ?? [];
  return dataLayer
    .filter((entry) => Array.isArray(entry) && entry[0] === "event")
    .map((entry) => String(entry[1]));
}

function clockInEvent(at = IN_EVENT) {
  Cypress.env("systemPeriod", "QUIZ");
  cy.clock(at, ["Date"]);
}

const popup = () => cy.get('[data-testid="event-popup"]');

/** 앱을 다시 켠 것(새 웹뷰 세션)처럼 세션 기록을 비우고 `at` 시각에 홈을 다시 열어 팝업이 없는지 본다. */
function expectHiddenAfterRelaunch(at: number) {
  cy.window().then((win) => win.sessionStorage.clear());
  cy.clock().then((clock) => clock.restore());
  clockInEvent(at);
  cy.reload();
  cy.contains("타임라인", { timeout: 10000 }).should("be.visible");
  cy.wait(1000);
  popup().should("not.exist");
}

describe("home event popup", () => {
  beforeEach(() => {
    Cypress.env("eventPopup", true);
    cy.mockApi();
    cy.login();
  });

  afterEach(() => {
    Cypress.env("eventPopup", false);
    Cypress.env("reviewPrompt", false);
  });

  it("기간 중 홈에 들어오면 이벤트를 보여 주고, [닫기]는 이번 세션만 닫아 앱을 다시 켜면 또 뜬다", () => {
    clockInEvent();
    cy.visit("/home");

    popup().should("be.visible");
    popup().within(() => {
      cy.contains("2026 YEAR-END EVENT").should("be.visible");
      cy.contains("ditto 연말 이벤트").should("be.visible");
      cy.contains("2분이면 끝나는 설문에 답해주시면").should("be.visible");
      cy.contains("10·11회차 퀴즈 참여자").should("be.visible");
      cy.contains("12.22(화) – 1.3(일)").should("be.visible");
      cy.contains("1만원 음료 기프티콘 (10명 추첨)").should("be.visible");
    });
    cy.window().should((win) => {
      expect(eventNames(win)).to.include("event_popup_view");
    });

    cy.contains("button", "닫기").click();
    popup().should("not.exist");

    // 같은 세션(홈 재진입·새로고침)에서는 다시 붙잡지 않는다.
    cy.reload();
    cy.contains("타임라인", { timeout: 10000 }).should("be.visible");
    cy.wait(1000);
    popup().should("not.exist");

    // 앱 재실행 = 새 웹뷰 세션 → 다시 뜬다.
    cy.window().then((win) => win.sessionStorage.clear());
    cy.reload();
    popup().should("be.visible");
  });

  it("[이벤트 참여하기]는 구글폼을 앱 밖에서 열고, 앱을 다시 켜도 기간 동안 다시 뜨지 않는다", () => {
    clockInEvent();
    cy.visit("/home", {
      onBeforeLoad(win) {
        cy.stub(win, "open").as("windowOpen");
      },
    });

    cy.contains("button", "이벤트 참여하기").click();
    cy.get("@windowOpen").should("have.been.calledWith", FORM_URL, "_blank", "noopener,noreferrer");
    popup().should("not.exist");
    cy.window().should((win) => {
      expect(eventNames(win)).to.include("event_popup_click");
    });

    expectHiddenAfterRelaunch(Date.parse("2027-01-03T14:00:00Z")); // 1.3(일) 23:00 KST — 마지막 날
  });

  it("[다시 보지 않기]는 앱을 다시 켜도 기간 동안 다시 뜨지 않는다", () => {
    clockInEvent();
    cy.visit("/home");
    cy.contains("button", "다시 보지 않기").click();
    popup().should("not.exist");

    expectHiddenAfterRelaunch(Date.parse("2027-01-03T14:00:00Z"));
  });

  it("기간 밖에는 뜨지 않는다", () => {
    clockInEvent(Date.parse("2027-01-03T15:00:00Z")); // 1.4(월) 00:00 KST — 끝난 직후
    cy.visit("/home");
    cy.contains("타임라인", { timeout: 10000 }).should("be.visible");
    cy.wait(1000);
    popup().should("not.exist");
  });

  it("미평가 유도가 있으면 그 모달이 먼저 뜨고, 건너뛴 뒤에 이벤트 팝업이 뜬다", () => {
    Cypress.env("reviewPrompt", true);
    clockInEvent();
    cy.visit("/home");
    cy.wait("@getMemberReviews");

    cy.contains("지난 채팅은 어떠셨나요?").should("be.visible");
    popup().should("not.exist");

    cy.contains("button", "건너뛰기").click();
    popup().should("be.visible");
  });
});
