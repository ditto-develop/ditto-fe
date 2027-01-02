/**
 * 1월 실험 B·A-2 — 1:1 종료 유형별 평가 문항과 시크릿 매칭 안내(ditto-server 위키 `기획서`·`be-req`).
 *
 * 서버가 `questionVersion: 2` 를 내려준 1:1 평가만 바뀐다. 버전이 없을 때 기존 화면 그대로인지는 rating.cy.ts 가 본다.
 */

type EndType = "EXPIRED" | "SELF_LEFT" | "PARTNER_LEFT" | "UNKNOWN";

const SECRET_TOAST = "평가를 제출했어요. 새로운 상대를 만날 기회가 있어요!";
const BASIC_TOAST = "평가를 제출했어요!";

function visitRating(endType: EndType, mockOptions: Parameters<typeof cy.mockApi>[0] = {}) {
  cy.clockPeriod("CHATTING");
  cy.mockApi(mockOptions);
  cy.login();
  cy.fixture("member-reviews.json").then((reviews: Record<string, unknown>[]) => {
    cy.intercept("GET", "**/api/v1/member-reviews", {
      success: true,
      data: reviews.map((review) =>
        review.matchType === "PERSONAL" ? { ...review, questionVersion: 2, endType } : review,
      ),
      error: null,
    }).as("getEndTypeReviews");
  });
  cy.visit("/chat/one-on-one/1/rate");
  cy.wait("@getEndTypeReviews");
  cy.contains("수민님 평가", { timeout: 8000 }).should("be.visible");
}

function submitWithStars(stars: number) {
  cy.get(`button[aria-label="${stars}점"]`).click();
  cy.contains("button", "평가 제출하기").should("have.attr", "aria-disabled", "false").click();
}

function expectEventCount(name: string, count: number) {
  cy.window().should((win) => {
    const dataLayer = (win as unknown as { dataLayer?: unknown[][] }).dataLayer ?? [];
    const found = dataLayer.filter((entry) => Array.isArray(entry) && entry[0] === "event" && entry[1] === name);
    expect(found, name).to.have.length(count);
  });
}

describe("1:1 종료 유형별 평가 문항", () => {
  it("직접 나갔으면 만남 상태 대신 나간 이유를 묻고, 만남 상태를 싣지 않는다", () => {
    visitRating("SELF_LEFT");

    cy.contains("많이 친해졌나요?").should("not.exist");
    cy.get('[role="radiogroup"][aria-label="대화방을 나가신 이유가 무엇인가요?"] button')
      .then(($options) => [...$options].map((option) => option.textContent?.trim()))
      .should("deep.equal", [
        "상대방의 답장이 없었어요",
        "상대방과 잘 맞지 않았어요",
        "대화할 소재가 부족했어요",
        "이미 연락처를 교환했어요",
        "기타",
      ]);

    cy.contains("button", "평가 제출하기").click();
    cy.contains("나간 이유와 별점은 필수로 선택해야 해요.").should("be.visible");

    cy.contains("button", "답장이 없었어요").click().should("have.attr", "aria-checked", "true");
    // 하나만 고른다.
    cy.contains("button", "기타").click().should("have.attr", "aria-checked", "true");
    cy.contains("button", "답장이 없었어요").should("have.attr", "aria-checked", "false");
    submitWithStars(3);

    cy.wait("@submitMemberReview").its("request.body").should("deep.equal", {
      questionVersion: 2,
      exitReason: "OTHER",
      rating: 3,
      comment: null,
    });
    cy.location("pathname").should("match", /^\/home\/?$/);
  });

  it("시간이 다 돼 끝났고 채팅만 했으면 지속 의향을 묻고, '아니요'도 그대로 보낸다", () => {
    visitRating("EXPIRED");

    cy.contains("대화를 더 이어가고 싶으셨나요?").should("not.exist");
    cy.contains("button", "채팅만 했어요").click();
    cy.contains("대화를 더 이어가고 싶으셨나요?").should("be.visible");

    // 답하지 않으면 제출되지 않는다.
    cy.get('button[aria-label="4점"]').click();
    cy.contains("button", "평가 제출하기").should("have.attr", "aria-disabled", "true").click();
    cy.contains("대화를 더 이어가고 싶었는지 선택해 주세요.").should("be.visible");
    cy.get("@submitMemberReview.all").should("have.length", 0);

    cy.contains("button", "아니요, 여기까지가 좋았어요").click();
    submitWithStars(4);
    cy.wait("@submitMemberReview").its("request.body").should("deep.equal", {
      questionVersion: 2,
      meetingStatus: "CHAT_ONLY",
      wantsToContinue: false,
      rating: 4,
      comment: null,
    });
  });

  it("만남 상태를 바꾸면 지속 의향 답을 지우고 싣지 않는다", () => {
    visitRating("EXPIRED");

    cy.contains("button", "채팅만 했어요").click();
    cy.contains("button", "네, 더 이어가고 싶었어요").click();
    cy.contains("button", "연락처 교환했어요").click();
    cy.contains("대화를 더 이어가고 싶으셨나요?").should("not.exist");

    // 되돌아오면 새로 고르게 한다.
    cy.contains("button", "채팅만 했어요").click();
    cy.contains("button", "네, 더 이어가고 싶었어요").should("have.attr", "aria-checked", "false");

    cy.contains("button", "연락처 교환했어요").click();
    submitWithStars(5);
    cy.wait("@submitMemberReview").its("request.body").should("deep.equal", {
      questionVersion: 2,
      meetingStatus: "CONTACT_EXCHANGED",
      rating: 5,
      comment: null,
    });
  });

  it("상대가 나갔으면 기존 만남 상태만 묻는다", () => {
    visitRating("PARTNER_LEFT");

    cy.contains("button", "채팅만 했어요").click();
    cy.contains("대화를 더 이어가고 싶으셨나요?").should("not.exist");
    submitWithStars(2);
    cy.wait("@submitMemberReview").its("request.body").should("deep.equal", {
      questionVersion: 2,
      meetingStatus: "CHAT_ONLY",
      rating: 2,
      comment: null,
    });
  });

  it("제출에 실패하면 고른 답이 남고, 바로 다시 눌러 제출할 수 있다", () => {
    visitRating("SELF_LEFT");
    let attempts = 0;
    cy.intercept("PUT", "**/api/v1/member-reviews/*/targets/*", (req) => {
      attempts += 1;
      if (attempts === 1) {
        req.reply({
          success: false,
          data: null,
          error: { code: "0000", message: "서버 오류", statusCode: 500 },
        });
        return;
      }
      req.reply({
        success: true,
        data: {
          reviewId: 11,
          status: "COMPLETED",
          answeredTargetCount: 1,
          totalTargetCount: 1,
          completedAt: "2026-06-06 10:30:00",
          rematch: null,
        },
        error: null,
      });
    }).as("retrySubmit");

    cy.contains("button", "잘 맞지 않았어요").click();
    submitWithStars(2);
    cy.wait("@retrySubmit");
    cy.contains("평가를 제출하지 못했어요. 다시 시도해 주세요.").should("be.visible");
    cy.contains("button", "잘 맞지 않았어요").should("have.attr", "aria-checked", "true");

    // 오류 토스트가 떠 있는 동안 성공해도 성공 안내가 보인다.
    cy.contains("button", "평가 제출하기").click();
    cy.wait("@retrySubmit").its("request.body.exitReason").should("eq", "NOT_COMPATIBLE");
    cy.contains(BASIC_TOAST).should("be.visible");
  });

  it("건너뛰면 제출하지 않고 대화방 목록으로 간다", () => {
    visitRating("SELF_LEFT");

    cy.contains("button", "잘 맞지 않았어요").click();
    cy.get('img[alt="close"]').click();
    cy.contains("평가를 건너뛸까요?").should("be.visible");
    cy.contains("button", "건너뛰기").click();
    cy.location("pathname").should("match", /^\/chat\/?$/);
    cy.get("@submitMemberReview.all").should("have.length", 0);
  });
});

describe("평가 제출 뒤 시크릿 매칭 안내", () => {
  function submitExitReason() {
    cy.contains("button", "답장이 없었어요").click();
    submitWithStars(3);
    cy.wait("@submitMemberReview");
    cy.location("pathname").should("match", /^\/home\/?$/);
  }

  ["auto-entered", "secret-result", "waiting"].forEach((state) => {
    it(`${state} 이면 기회를 한 번 안내하고 노출을 센다`, () => {
      visitRating("SELF_LEFT", { secretMatchingFixture: `secret-matching-${state}.json` });
      submitExitReason();

      cy.contains(SECRET_TOAST).should("be.visible");
      cy.contains(BASIC_TOAST).should("not.exist");
      expectEventCount("secret_toast_eligible", 1);
      expectEventCount("secret_toast_shown", 1);
    });
  });

  ["none", "eligible", "ended"].forEach((state) => {
    it(`${state} 이면 기본 안내만 한다`, () => {
      visitRating("SELF_LEFT", { secretMatchingFixture: `secret-matching-${state}.json` });
      submitExitReason();

      cy.contains(BASIC_TOAST).should("be.visible");
      expectEventCount("secret_toast_eligible", 0);
    });
  });

  it("상태 조회가 늦어도 이동을 막지 않고 기본 안내를 보여 준다", () => {
    visitRating("SELF_LEFT");
    cy.fixture("secret-matching-auto-entered.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/matching/secret-state*", {
        delay: 5000,
        body: { success: true, data, error: null },
      });
    });
    submitExitReason();

    cy.contains(BASIC_TOAST).should("be.visible");
    expectEventCount("secret_toast_eligible", 0);
  });

  it("상대를 신고하러 가면 안내하지 않는다", () => {
    visitRating("SELF_LEFT", { secretMatchingFixture: "secret-matching-auto-entered.json" });
    cy.contains("사용자 신고하기").click();
    cy.contains("button", "답장이 없었어요").click();
    submitWithStars(1);

    cy.location("pathname").should("match", /^\/report\/?$/);
    cy.contains(BASIC_TOAST).should("be.visible");
    expectEventCount("secret_toast_eligible", 0);
  });

  it("문항 버전이 없는 평가에서는 대상 상태여도 안내하지 않는다", () => {
    cy.clockPeriod("CHATTING");
    cy.mockApi({ secretMatchingFixture: "secret-matching-auto-entered.json" });
    cy.login();
    cy.visit("/chat/one-on-one/1/rate");
    cy.contains("button", "채팅만 했어요", { timeout: 8000 }).click();
    submitWithStars(5);

    cy.contains(BASIC_TOAST).should("be.visible");
    expectEventCount("secret_toast_eligible", 0);
  });
});
