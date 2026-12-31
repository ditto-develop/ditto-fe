// 그룹 방은 별도 엔드포인트가 없다. 1:1·재매칭과 같은 `/api/v1/chat/rooms` 계약을 쓰고
// `sourceType: "GROUP"`으로만 구분된다(BE #119 그룹 방 자동 생성).
// 따라서 cy.mockApi()의 chat-rooms 픽스처(roomId 3 = GROUP)만으로 커버된다.
describe("group chat room", () => {
  beforeEach(() => {
    cy.clockPeriod("CHATTING");
    cy.mockApi();
    cy.login();
  });

  it("opens the group room from the chat list", () => {
    cy.visit("/chat");
    cy.wait("@getChatRooms");

    cy.contains("다들 안녕하세요!", { timeout: 8000 }).click();
    cy.location("pathname", { timeout: 6000 }).should("include", "/chat/group/3");
  });

  // 앱을 켜 둔 동안 상대가 이름이나 사진을 바꿀 수 있다.
  it("fetches member profiles again every time the room is opened", () => {
    cy.intercept("GET", "**/api/v1/users/2/profile", cy.spy().as("memberProfile"));
    cy.visit("/chat");
    cy.contains("다들 안녕하세요!", { timeout: 8000 }).should("be.visible");
    cy.get("@memberProfile").should("have.been.calledOnce");

    cy.contains("다들 안녕하세요!").click();
    cy.location("pathname", { timeout: 6000 }).should("include", "/chat/group/3");
    cy.get("@memberProfile").should("have.been.calledTwice");
  });

  it("unlocks scrolling when leaving the room with a member profile open", () => {
    cy.visit("/chat");
    cy.contains("다들 안녕하세요!", { timeout: 8000 }).click();
    cy.get('img[alt="더보기"]', { timeout: 8000 }).click();
    cy.contains("멤버 목록").click();
    cy.get('[data-cy="group-member-card"]', { timeout: 6000 }).first().click();
    cy.get("body").should("have.css", "overflow-y", "hidden");

    cy.go("back");
    cy.location("pathname", { timeout: 6000 }).should("match", /^\/chat\/?$/);
    cy.get("body").should("not.have.css", "overflow-y", "hidden");
  });

  it("loads members and messages from the shared room contract", () => {
    cy.visit("/chat/group/3");

    cy.wait("@getChatRooms");
    cy.wait("@getChatMessages");

    // 헤더 타이틀은 서버가 내려준 그룹 퀴즈 주제(roomName)다.
    cy.contains("주말 취미 퀴즈", { timeout: 8000 }).should("be.visible");

    // 메시지는 1:1과 같은 커서 페이징 응답을 그대로 쓴다.
    // 그려졌는지만 본다. 픽스처의 최신 메시지는 투표 시스템 메시지라 이 둘은 그 위에 있고,
    // 투표 배너가 먼저 붙으면 화면 위로 밀려나는 게 정상이다(아래 "surfaces the meeting vote banner" 주석 참고).
    cy.contains("다들 안녕하세요!").should("exist");
    cy.contains("반가워요! 이번 주말 시간 어떠세요?").should("exist");
  });

  // 투표 자체의 플로우는 group-vote.cy.ts가 다룬다.
  it("surfaces the meeting vote banner in the room", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getChatRooms");
    cy.wait("@getRoomVotes");

    /*
     * 메시지가 그려졌는지만 확인한다 — 보이는지까지 따지지 않는 이유가 있다.
     * 투표 배너가 붙으면 목록이 그만큼 짧아지고, 목록은 바닥(= 최신 메시지)에 붙으므로
     * 이 메시지는 위로 밀려 화면 밖에 있는 것이 정상이다. 예전에는 배너가 높이를 줄여도
     * 목록이 바닥을 다시 잡지 않아 우연히 보였다(useStayAtBottom 이 고친 증상).
     */
    cy.contains("다들 안녕하세요!", { timeout: 8000 }).should("exist");
    cy.contains("만남 투표 진행 중").should("be.visible");
  });

  // 캐리커처를 눌러도 반응이 없었다(QA 2026-10-26). 1:1 방처럼 보낸 사람의 프로필을 연다.
  it("opens the sender profile from a message avatar", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getChatRooms");
    cy.contains("다들 안녕하세요!", { timeout: 8000 }).should("exist");

    // 멤버 프로필(public-profile.json)은 모두 "수민"이다. 아무 말풍선의 아바타나 눌러도 된다.
    cy.get('button[aria-label="수민 프로필 보기"]', { timeout: 8000 }).last().scrollIntoView().click();
    // 소개노트 전체가 보인다(intro-notes.json 의 Q1 답) — 멤버 프로필 화면이 열렸다.
    cy.contains("짐은 단출하게 챙기는 편이에요.", { timeout: 6000 }).should("exist");
  });

  /**
   * 나가기 뒤 행선지(2026-10-04 QA, 서버 #247). 열린 방에서 나가면 서버가 응답 전에 나간 사람의
   * 평가를 열므로 평가 화면으로, 개방 전 방은 방이 끝날 때 열리므로 목록으로 간다.
   */
  describe("leaving the room", () => {
    function visitRoomWithStatus(status: "ACTIVE" | "SCHEDULED") {
      cy.fixture("chat-rooms.json").then((rooms: Record<string, unknown>[]) => {
        cy.intercept("GET", "**/api/**/chat/rooms", {
          statusCode: 200,
          body: {
            success: true,
            data: rooms.map((room) => (room.roomId === 3 ? { ...room, status } : room)),
          },
        }).as("roomsWithStatus");
      });
      cy.visit("/chat/group/3");
      cy.wait("@roomsWithStatus");
    }

    function leaveRoom() {
      // 방 이름은 방 정보를 찾은 뒤에 그려진다 — 이 뒤로는 화면이 방 상태를 안다.
      cy.contains("주말 취미 퀴즈", { timeout: 8000 }).should("be.visible");
      cy.get('img[alt="더보기"]').first().click();
      cy.contains("대화방 나가기").click();
      cy.contains("정말 대화방을 나가시겠어요?").should("be.visible");
      cy.contains("button", "나가기").click();
      cy.wait("@leaveChatRoom");
    }

    it("opens the review right after leaving an open room", () => {
      visitRoomWithStatus("ACTIVE");
      leaveRoom();
      cy.location("pathname", { timeout: 6000 }).should("match", /^\/chat\/group\/3\/rate\/?$/);
    });

    it("returns to the chat list after leaving a room before it opens", () => {
      visitRoomWithStatus("SCHEDULED");
      leaveRoom();
      cy.location("pathname", { timeout: 6000 }).should("match", /^\/chat\/?$/);
    });
  });

  // 멤버별 답변 일치 배지는 GET /api/v1/users/{id}/answers 의 일치 개수로 그린다.
  // 서버는 상대의 선택지 원문도, 등급 문구도 주지 않는다 — 문구는 FE(getMatchBadgeInfo)가 만든다.
  describe("member list — 답변 일치 배지", () => {
    function openMemberList() {
      cy.visit("/chat/group/3");
      cy.wait("@getChatRooms");
      // 방이 그려졌는지만 기다린다. 이 메시지는 투표 배너가 먼저 붙으면 화면 위로 밀려나므로
      // 보이는지를 따지면 배너와 메시지의 도착 순서에 따라 실패한다(위 투표 배너 테스트 주석 참고).
      cy.contains("다들 안녕하세요!", { timeout: 8000 }).should("exist");

      cy.get('img[alt="더보기"]').click();
      cy.contains("멤버 목록").click();
      cy.contains("멤버 전체보기", { timeout: 6000 }).should("be.visible");
    }

    it("일치 개수로 등급 배지와 문구를 그린다", () => {
      openMemberList();
      cy.wait("@getUserAnswerMatch");

      cy.contains("😊 대부분 비슷하게 생각해요").should("be.visible");
      cy.contains("12개중 9개 일치").should("be.visible");
    });

    // 함께 완주한 퀴즈셋이 없으면 quizSetId: null 로 온다(403이 아니다).
    it("함께 완주한 퀴즈셋이 없으면 배지를 숨긴다", () => {
      cy.intercept("GET", "**/api/v1/users/*/answers", {
        success: true,
        data: { quizSetId: null, matchedCount: 0, totalCount: 0, matchRate: 0.0 },
      }).as("getUserAnswerMatchEmpty");

      openMemberList();
      cy.wait("@getUserAnswerMatchEmpty");

      cy.contains("개 일치").should("not.exist");
    });
  });
});
