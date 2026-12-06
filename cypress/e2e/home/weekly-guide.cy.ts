/**
 * 홈 타임라인 제목 옆 ? 로 여는 이용 가이드 시트.
 *
 * 한 주의 흐름(퀴즈 → 매칭 → 대화)을 앱 안에서 몇 줄로 보여 주고, 자세한 내용은 설정 > 가이드와 같은
 * 노션 문서로 보낸다. 시크릿 매칭 안내는 `SECRET_MATCHING` 이 켜졌을 때만 보인다.
 */
const GUIDE_URL = "https://absorbed-platypus-f50.notion.site/ditto-3e86d9645e8b8071be49c47791bfed55?pvs=143";

function eventNames(win: Window): string[] {
  const dataLayer = (win as unknown as { dataLayer?: unknown[][] }).dataLayer ?? [];
  return dataLayer
    .filter((entry) => Array.isArray(entry) && entry[0] === "event")
    .map((entry) => String(entry[1]));
}

function openGuide() {
  cy.contains("타임라인", { timeout: 10000 }).should("be.visible");
  cy.get('[data-cy="home-card-skeleton"]', { timeout: 10000 }).should("not.exist");
  cy.get('button[aria-label="디토 이용 가이드"]').click();
  cy.contains("디토는 매주 이렇게 진행돼요").should("be.visible");
}

describe("home weekly guide", () => {
  beforeEach(() => {
    cy.clockPeriod("QUIZ");
    cy.mockApi();
    cy.login();
  });

  it("타임라인 ? 를 누르면 한 주의 흐름을 보여 주고 닫을 수 있다", () => {
    cy.visit("/home");
    openGuide();

    cy.contains("월~수 · 퀴즈").should("be.visible");
    cy.contains("목 · 매칭").should("be.visible");
    cy.contains("금~일 · 대화").should("be.visible");
    cy.contains("시크릿 매칭에서 한 번 더").should("be.visible");
    cy.window().should((win) => {
      expect(eventNames(win)).to.include("guide_open");
    });

    cy.get('button[aria-label="닫기"]').click();
    cy.contains("디토는 매주 이렇게 진행돼요").should("not.exist");
  });

  it("[자세한 가이드 보기]는 설정 > 가이드와 같은 노션 문서를 연다", () => {
    cy.visit("/home", {
      onBeforeLoad(win) {
        cy.stub(win, "open").as("windowOpen");
      },
    });
    openGuide();

    cy.contains("button", "자세한 가이드 보기").click();
    cy.get("@windowOpen").should("have.been.calledWith", GUIDE_URL, "_blank", "noopener,noreferrer");
    cy.window().should((win) => {
      expect(eventNames(win)).to.include("guide_detail_open");
    });
  });

  it("시크릿 매칭이 꺼져 있으면 시크릿 안내를 넣지 않는다", () => {
    cy.mockFeatureFlags({ SECRET_MATCHING: false });
    cy.visit("/home");
    openGuide();

    cy.contains("금~일 · 대화").should("be.visible");
    cy.contains("시크릿 매칭").should("not.exist");
  });
});
