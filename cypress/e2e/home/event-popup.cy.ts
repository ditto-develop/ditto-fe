/**
 * 홈 이벤트 팝업(2026 연말 이벤트, 12.22–1.3 KST).
 *
 * 세션당 한 번 뜨고, [하루 동안 보지 않기]는 24시간 동안 이 기기에서 숨긴다. 미평가 유도 모달이 있으면
 * 그게 먼저고, 닫힌 뒤에 뜬다. 기간 밖에는 뜨지 않는다.
 */
const FORM_URL = "https://forms.gle/WZD3rFtmJB48oUQd8";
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

  it("기간 중 홈에 들어오면 이벤트를 보여 주고, [닫기] 뒤에는 이번 세션에 다시 뜨지 않는다", () => {
    clockInEvent();
    cy.visit("/home");

    popup().should("be.visible");
    popup().within(() => {
      cy.contains("2026 YEAR-END EVENT").should("be.visible");
      cy.contains("Ditto 연말 이벤트").should("be.visible");
      cy.contains("12월 디토 퀴즈 참여자").should("be.visible");
      cy.contains("12.22(화) – 1.3(일)").should("be.visible");
      cy.contains("1만원 음료 기프티콘(추첨)").should("be.visible");
    });
    cy.window().should((win) => {
      expect(eventNames(win)).to.include("event_popup_view");
    });

    cy.contains("button", "닫기").click();
    popup().should("not.exist");

    cy.reload();
    cy.contains("타임라인", { timeout: 10000 }).should("be.visible");
    cy.wait(1000);
    popup().should("not.exist");
  });

  it("[이벤트 참여하기]는 구글폼을 앱 밖에서 열고 팝업을 닫는다", () => {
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
  });

  it("[하루 동안 보지 않기]는 앱을 다시 켜도 24시간 동안 숨기고, 지나면 다시 보여 준다", () => {
    clockInEvent();
    cy.visit("/home");
    cy.contains("button", "하루 동안 보지 않기").click();
    popup().should("not.exist");

    // 앱 재실행 = 새 웹뷰 세션. 세션 기록이 비워져도 하루 동안은 숨긴다.
    cy.window().then((win) => win.sessionStorage.clear());
    cy.reload();
    cy.contains("타임라인", { timeout: 10000 }).should("be.visible");
    cy.wait(1000);
    popup().should("not.exist");

    // 25시간 뒤 새 세션에서는 다시 뜬다.
    cy.window().then((win) => win.sessionStorage.clear());
    cy.clock().then((clock) => clock.restore());
    clockInEvent(IN_EVENT + 25 * 60 * 60 * 1000);
    cy.reload();
    popup().should("be.visible");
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
