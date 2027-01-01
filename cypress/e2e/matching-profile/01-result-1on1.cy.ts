/**
 * Figma "3.1 매칭 & 프로필" — 3.1 매칭 결과 1:1 매칭 (WF-06)
 * node-id 673-12674
 *
 * /matching 페이지의 1:1 매칭 결과 리스트.
 * - 헤더(라벨/타이틀/설명/탭)
 * - 후보 카드(등급 라벨링, 일치 수, 프로필 미리보기)
 * - 요청하기 / 수락하기 탭 상태
 * - 상대가 신청한 카드 상태 / 내가 신청한 카드 상태
 * - 빈 상태
 * - 프로필 카드 → 소개노트 진입
 */
describe("3.1 매칭 결과 - 1:1 매칭 (WF-06)", () => {
  beforeEach(() => {
    cy.clockPeriod("MATCHING");
    cy.login();
  });

  describe("헤더", () => {
    it("라벨 · 타이틀 · 설명 · 탭이 노출된다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-populated.json" });
      cy.visit("/matching");

      cy.contains("1:1 매칭", { timeout: 6000 }).should("be.visible");
      cy.contains("이번 주 매칭 결과").should("be.visible");
      cy.contains("나와 가장 비슷한 답을 한 사람들을 찾았어요.").should("be.visible");
      cy.contains("요청하기").should("be.visible");
      cy.contains("수락하기").should("be.visible");
    });
  });

  describe("후보 카드 — 프로필 미리보기 + 등급 라벨링", () => {
    beforeEach(() => {
      cy.mockApi({ matchesFixture: "matches-1on1-populated.json" });
      cy.visit("/matching");
    });

    it("등급 라벨과 일치 수가 노출된다", () => {
      cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
      cy.contains("🌟 당신과 가장 비슷해요").should("be.visible");
      cy.contains("12개중 11개 일치").should("be.visible");
    });

    it("닉네임 · 나이 · 성별 · 지역 · 한줄소개가 노출된다", () => {
      cy.contains("수민", { timeout: 6000 }).should("be.visible");
      cy.contains("여행과 커피를 좋아해요.").should("be.visible");
    });
  });

  describe("요청하기 탭", () => {
    it("신청 이력이 없어도 다음 목록 조회에서 빠진 후보는 사라진다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-received.json" });
      cy.visit("/matching");
      cy.contains("수민", { timeout: 6000 }).should("be.visible");
      cy.fixture("matches-1on1-received.json").then((result) => {
        cy.intercept("GET", "**/api/v1/matches/1on1*", {
          success: true,
          data: { ...result, candidates: [] },
        }).as("refreshedCandidates");
      });
      cy.wait("@refreshedCandidates", { timeout: 8000 });
      cy.contains("요청할 수 있는 후보가 없어요").should("be.visible");
      cy.contains("수민").should("not.exist");
    });

    it("받은 요청이 없는 후보가 요청하기 탭에 노출된다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-populated.json" });
      cy.visit("/matching");

      cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
      cy.contains("수민").should("be.visible");
    });

    it("요청할 후보가 없으면 빈 상태가 노출된다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-all-received.json", matchingStatusFixture: "matching-status-all-received.json" });
      cy.visit("/matching");

      cy.contains("요청할 수 있는 후보가 없어요", { timeout: 6000 }).should("be.visible");
      cy.contains("이번 주 매칭된 후보가 모두 나에게 먼저 연락했어요").should("be.visible");
    });
  });

  describe("수락하기 탭", () => {
    it("상대가 신청한 후보가 수락하기 탭에 노출되고 상태 문구가 보인다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-received.json", matchingStatusFixture: "matching-status-received.json" });
      cy.visit("/matching");

      cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
      cy.contains("수락하기").click();

      cy.contains("수민").should("be.visible");
      cy.contains("상대가 대화를 신청했어요").should("be.visible");
    });

    it("받은 요청이 없으면 빈 상태가 노출된다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-populated.json" });
      cy.visit("/matching");

      cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
      cy.contains("수락하기").click();

      cy.contains("아직 받은 요청이 없어요").should("be.visible");
      cy.contains("나와 닮은 누군가가 용기를 내고 있을지도 몰라요").should("be.visible");
    });
  });

  // 아직 답하지 않은(PENDING) 받은 신청이 있는 동안만 수락하기 탭에 점을 띄운다.
  // 탭을 열어 보기만 해서는 꺼지지 않고, 수락·거절해야 꺼진다(2026-11-23 결정).
  describe("수락하기 탭 레드닷", () => {
    const acceptDot = '[data-testid="segmented-control-dot-accept"]';
    const requestDot = '[data-testid="segmented-control-dot-request"]';

    type Status = { receivedRequests: object[] };

    // 나중에 건 intercept 가 먼저 맞는다 — mockApi 의 상태 응답을 덮어쓴다.
    const stubStatus = (fixture: string, transform: (status: Status) => object = (status) => status) => {
      cy.fixture(fixture).then((status: Status) => {
        cy.intercept("GET", "**/api/**/matching/status/**", {
          statusCode: 200,
          body: { success: true, data: transform(status) },
        }).as("getStubbedStatus");
      });
    };

    it("답하지 않은 신청이 있으면 수락하기 탭에만 점이 뜨고, 탭을 열어도 남는다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-received.json", matchingStatusFixture: "matching-status-received.json" });
      cy.visit("/matching");

      cy.get(acceptDot, { timeout: 6000 }).should("be.visible");
      cy.get(requestDot).should("not.exist");

      cy.contains("수락하기").click();
      cy.contains("상대가 대화를 신청했어요").should("be.visible");
      cy.get(acceptDot).should("be.visible");
    });

    it("받은 신청이 없으면 점이 없다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-populated.json" });
      cy.visit("/matching");

      // 후보는 상태 조회까지 끝난 뒤에 그려진다 — 후보가 보이면 점 여부도 정해진 상태다.
      cy.contains("수민", { timeout: 6000 }).should("be.visible");
      cy.get(acceptDot).should("not.exist");
    });

    it("거절한 신청만 있으면 점이 없다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-received.json", matchingStatusFixture: "matching-status-rejected.json" });
      cy.visit("/matching");

      cy.contains("내가 신청을 거절했어요", { timeout: 6000 }).should("be.visible");
      cy.get(acceptDot).should("not.exist");
    });

    it("수락한 신청은 수락하기 탭에 남지만 점은 없다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-received.json" });
      stubStatus("matching-status-received.json", (status) => ({
        ...status,
        hasAcceptedMatch: true,
        acceptedMatchUserId: 501,
        receivedRequests: status.receivedRequests.map((request) => ({ ...request, status: "ACCEPTED" })),
      }));
      cy.visit("/matching");
      cy.wait("@getStubbedStatus");

      cy.contains("수락하기").click();
      cy.contains("수민", { timeout: 6000 }).should("be.visible");
      cy.get(acceptDot).should("not.exist");
    });

    it("화면을 열어 둔 채로 신청에 답하면 다음 상태 조회에서 점이 꺼진다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-received.json", matchingStatusFixture: "matching-status-received.json" });
      cy.visit("/matching");
      cy.get(acceptDot, { timeout: 6000 }).should("be.visible");

      // 다른 기기에서 거절한 상황. 상태 폴링은 5초 간격이다.
      stubStatus("matching-status-rejected.json");
      cy.wait("@getStubbedStatus", { timeout: 8000 });
      cy.get(acceptDot).should("not.exist");
    });
  });

  describe("거절된 요청", () => {
    // 서버는 거절된 요청도 목록에 그대로 내려준다(보낸 목록에서 "거절당함"을 보여주려면 필요).
    // 화면이 상태로 걸러야 하며, 걸러지지 않으면 이미 거절한 요청이 수락하기 탭에 계속 남는다.
    beforeEach(() => {
      cy.mockApi({
        matchesFixture: "matches-1on1-received.json",
        matchingStatusFixture: "matching-status-rejected.json",
      });
      cy.visit("/matching");
      cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
    });

    it("거절한 요청은 수락하기 탭에서 사라진다", () => {
      cy.contains("수락하기").click();

      cy.contains("아직 받은 요청이 없어요").should("be.visible");
      cy.contains("상대가 대화를 신청했어요").should("not.exist");
    });

    it("내가 거절한 후보에는 내가 거절했다는 상태가 표시된다", () => {
      cy.contains("수민").should("be.visible");
      cy.contains("내가 신청을 거절했어요").should("be.visible");
    });

    // "내가 거절했다"와 "거절당했다"는 사용자에게 전혀 다른 사실이라 문구를 나눈다.
    it("내가 보낸 신청이 거절되면 거절당했다는 상태가 표시된다", () => {
      cy.mockApi({
        matchesFixture: "matches-1on1-received.json",
        matchingStatusFixture: "matching-status-sent-rejected.json",
      });
      cy.visit("/matching");

      cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
      cy.contains("수민").should("be.visible");
      cy.contains("상대방이 신청을 거절했어요").should("be.visible");
      // 수락 대기로 오해하게 두지 않는다 — 거절 전에는 이 문구가 떠 있었다
      cy.contains("내가 대화를 신청했어요").should("not.exist");
    });

    // 누군가 이번 주 1:1 이 성사되면 서버가 그 주의 다른 대기 신청을 CANCELLED 로 바꾼다(BE #236).
    // 거절한 적 없는 회원이 "거절"로 보인다는 문의가 들어와 거절과 문구를 나눈다(2026-10-22,
    // 2026-10-07 의 "거절과 같게" 결정을 뒤집음). 누가 성사됐는지는 hasAcceptedMatch 로 가른다.
    describe("다른 성사로 취소된 신청(CANCELLED)", () => {
      const visitWithCancelled = (
        fixture: string,
        overrides: { hasAcceptedMatch: boolean; acceptedMatchUserId: number | null },
      ) => {
        cy.mockApi({ matchesFixture: "matches-1on1-received.json" });
        cy.fixture(fixture).then((status: { sentRequests: object[]; receivedRequests: object[] }) => {
          const cancel = (requests: object[]) => requests.map((request) => ({ ...request, status: "CANCELLED" }));
          cy.intercept("GET", "**/api/**/matching/status/**", {
            statusCode: 200,
            body: {
              success: true,
              data: {
                ...status,
                ...overrides,
                sentRequests: cancel(status.sentRequests),
                receivedRequests: cancel(status.receivedRequests),
              },
            },
          }).as("getCancelledStatus");
        });
        cy.visit("/matching");
        cy.wait("@getCancelledStatus");
        cy.contains("이번 주 매칭 결과", { timeout: 6000 }).should("be.visible");
      };

      it("상대가 다른 분과 성사되면 보낸 신청의 후보가 사라진다", () => {
        visitWithCancelled("matching-status-sent-rejected.json", {
          hasAcceptedMatch: false,
          acceptedMatchUserId: null,
        });

        cy.contains("요청할 수 있는 후보가 없어요").should("be.visible");
        cy.contains("수민").should("not.exist");
        cy.contains("상대방이 신청을 거절했어요").should("not.exist");
        cy.contains("내가 대화를 신청했어요").should("not.exist");
      });

      it("내가 다른 분과 성사되면 받은 신청에 연결되지 않았다고 표시된다", () => {
        visitWithCancelled("matching-status-rejected.json", {
          hasAcceptedMatch: true,
          acceptedMatchUserId: 999,
        });

        cy.contains("다른 분과 대화를 시작해서 연결되지 않았어요").should("be.visible");
        cy.contains("내가 신청을 거절했어요").should("not.exist");
        cy.contains("상대가 대화를 신청했어요").should("not.exist");
      });

      it("상대가 다른 분과 성사되면 받은 신청의 후보도 사라진다", () => {
        visitWithCancelled("matching-status-rejected.json", {
          hasAcceptedMatch: false,
          acceptedMatchUserId: null,
        });
        cy.contains("요청할 수 있는 후보가 없어요").should("be.visible");
        cy.contains("수민").should("not.exist");
        cy.contains("수락하기").click();
        cy.contains("아직 받은 요청이 없어요").should("be.visible");
      });
    });

    // 같은 주에는 다시 신청할 수 없다 — 서버가 MATCH_REQUEST_ALREADY_EXISTS 로 막으므로
    // 신청 버튼을 되살리면 누를 때마다 실패한다.
    it("거절된 후보의 소개노트에서는 대화를 다시 신청할 수 없다", () => {
      cy.contains("수민").click();

      cy.location("pathname", { timeout: 6000 }).should("match", /^\/profile\/501\/?$/);
      cy.contains("이번 주에는 연결되지 않았어요").should("be.visible");
      cy.contains("대화 신청하기").should("not.exist");
    });
  });

  describe("프로필 카드 → 소개노트 진입", () => {
    it("후보 카드를 누르면 해당 프로필 소개노트로 이동한다", () => {
      cy.mockApi({ matchesFixture: "matches-1on1-populated.json" });
      cy.visit("/matching");

      cy.contains("수민", { timeout: 6000 }).click();
      cy.location("pathname", { timeout: 6000 }).should("match", /^\/profile\/501\/?$/);
      cy.contains("대화 신청하기").should("be.visible");
    });
  });
});
