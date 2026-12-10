const CHUNK_PATH = "/_next/static/chunks/cypress-chunk-check.js";
const CHUNK_RELOAD_MARK_KEY = "ditto:chunk-reload-at";
const RELOAD_SENTINEL = "__chunkReloadSentinel";

function openHomeWithSentinel() {
  cy.intercept({ method: "GET", pathname: CHUNK_PATH }, { forceNetworkError: true });
  cy.visit("/home");
  cy.get("nav", { timeout: 8000 }).should("be.visible");
  cy.window().then((win) => {
    Object.assign(win, { [RELOAD_SENTINEL]: true });
  });
}

function injectFailingChunk(win: Cypress.AUTWindow) {
  const script = win.document.createElement("script");
  script.src = CHUNK_PATH;
  win.document.head.appendChild(script);
}

describe("chunk reload guard", () => {
  beforeEach(() => {
    cy.mockApi();
    cy.login();
  });

  it("우리 청크를 못 받으면 잠깐 뒤 새로고침한다", () => {
    openHomeWithSentinel();
    cy.window().then(injectFailingChunk);

    cy.window({ timeout: 5000 }).should("not.have.property", RELOAD_SENTINEL);
    cy.window().its("sessionStorage").invoke("getItem", CHUNK_RELOAD_MARK_KEY).should("exist");
  });

  it("다른 문서로 이동하는 중에 끊긴 청크로는 바로 새로고침하지 않는다", () => {
    cy.intercept({ method: "GET", pathname: "/settings/" }, (request) => {
      request.on("response", (response) => {
        response.setDelay(4000);
      });
    });
    openHomeWithSentinel();
    cy.window().then((win) => {
      cy.spy(win.console, "warn").as("warn");
      win.location.assign("/settings/");
      injectFailingChunk(win);
    });

    cy.get("@warn", { timeout: 3000 }).should("be.calledWithMatch", "새로고침을 미룬다");
    cy.window().its("sessionStorage").invoke("getItem", CHUNK_RELOAD_MARK_KEY).should("be.null");
  });

  it("이동이 취소돼 문서가 그대로 남으면 결국 새로고침한다", () => {
    cy.intercept({ method: "GET", pathname: "/settings/" }, (request) => {
      request.on("response", (response) => {
        response.setDelay(4000);
      });
    });
    openHomeWithSentinel();
    cy.window().then((win) => {
      win.location.assign("/settings/");
      win.stop();
      injectFailingChunk(win);
    });

    cy.window({ timeout: 15000 }).should("not.have.property", RELOAD_SENTINEL);
    cy.window().its("sessionStorage").invoke("getItem", CHUNK_RELOAD_MARK_KEY).should("exist");
  });
});
