// 그룹 만남 투표(BE 위키 Frontend-Vote-Guide).
//
// 투표는 별도 STOMP destination이 없고 방 토픽의 SYSTEM 메시지(`VOTE_CREATED:{id}`)로만
// 신호가 온다. 화면 복구의 기준은 `GET /chat/rooms/{id}/votes`이므로, 여기서도 목록 REST가
// 돌려주는 상태만으로 배너·카드·제출·결과가 전부 그려지는지 확인한다.
//
// 투표 '생성' 플로우는 카카오 지도 SDK의 장소 검색에 의존해 E2E로 고정할 수 없다.
// 생성 진입점의 노출/숨김 규칙만 여기서 검증한다.
const SUBMISSION = '[aria-labelledby="vote-submission-title"]';
const RESULTS = '[aria-label="투표 결과"]';

/** 배너의 '투표하기' 버튼으로 제출 화면을 연다(아직 한 표도 안 던진 상태). */
function openSubmission() {
  cy.contains("만남 투표 진행 중", { timeout: 8000 }).should("be.visible");
  cy.contains("button", "투표하기").click();
  cy.get(SUBMISSION, { timeout: 8000 }).should("be.visible");
}

describe("group meeting vote", () => {
  beforeEach(() => {
    cy.clockPeriod("CHATTING");
    cy.mockApi();
    cy.login();
  });

  it("shows the open-vote banner and the created-vote card", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getChatRooms");
    cy.wait("@getRoomVotes");

    cy.contains("만남 투표 진행 중", { timeout: 8000 }).should("be.visible");
    // VOTE_CREATED SYSTEM 메시지는 평문이 아니라 카드로 그려진다.
    cy.contains("만남 투표가 열렸어요!").should("be.visible");
    cy.contains("강남역 스타벅스 외 1개").should("be.visible");
  });

  it("shows the room's first vote as soon as another member creates it", () => {
    let deliver: (payload: object) => void = () => { throw new Error("socket not subscribed"); };
    let subscribed = false;
    let created = false;
    cy.fixture("group-votes.json").then((votes: Array<{ status: string }>) => {
      cy.intercept("GET", "**/api/**/chat/rooms/3/votes", (req) => {
        const data = created ? votes.filter((vote) => vote.status === "OPEN") : [];
        req.reply({ body: { success: true, data } });
      }).as("getVotes");
    });
    cy.fixture("group-chat-messages.json").then((page: { messages: Array<{ messageType: string }> }) => {
      const messages = page.messages.filter((message) => message.messageType === "TEXT");
      cy.intercept("GET", "**/api/**/chat/rooms/3/messages*", {
        body: { success: true, data: { messages, nextCursor: null } },
      }).as("getMessages");
    });

    cy.visit("/chat/group/3", {
      onBeforeLoad(win) {
        const OriginalWebSocket = win.WebSocket;
        class ChatSocket {
          readyState = 1;
          binaryType = "arraybuffer";
          onopen: (() => void) | null = null;
          onmessage: ((event: { data: string }) => void) | null = null;
          onclose: (() => void) | null = null;
          constructor() { setTimeout(() => this.onopen?.(), 0); }
          send(frame: string) {
            if (frame.startsWith("CONNECT")) {
              setTimeout(() => this.onmessage?.({
                data: "CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0",
              }), 0);
            }
            if (frame.startsWith("SUBSCRIBE")) {
              const subscription = frame.match(/\nid:([^\n]+)/)?.[1];
              deliver = (payload) => this.onmessage?.({
                data: `MESSAGE\nsubscription:${subscription}\nmessage-id:vote\ndestination:/sub/chat/rooms/3\n\n${JSON.stringify(payload)}\0`,
              });
              subscribed = true;
            }
          }
          close() { this.readyState = 3; }
        }
        win.WebSocket = new Proxy(OriginalWebSocket, {
          construct(target, args) {
            return String(args[0]).endsWith("/ws")
              ? new ChatSocket()
              : Reflect.construct(target, args);
          },
        });
      },
    });
    cy.wait("@getMessages");
    cy.wait("@getVotes");
    cy.contains("다들 안녕하세요!", { timeout: 8000 }).should("be.visible");
    cy.contains("만남 투표 진행 중").should("not.exist");
    cy.wrap(null).should(() => expect(subscribed).to.equal(true));

    cy.then(() => {
      created = true;
      deliver({
        id: 43, roomId: 3, senderId: 2, messageType: "SYSTEM", content: "VOTE_CREATED:41",
        imageUrl: null, createdAt: "2026-06-05 18:10:00",
      });
    });
    cy.contains("만남 투표 진행 중").should("be.visible");
    cy.contains("강남역 스타벅스 외 1개").should("be.visible");
    cy.contains("시간 미정").should("not.exist");
  });

  it("hides the create entry point while a vote is open", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    cy.contains("만남 투표 진행 중", { timeout: 8000 }).should("be.visible");
    cy.get('img[alt="더보기"]').click();
    cy.contains("멤버 목록").should("be.visible");
    // 방당 열린 투표는 하나뿐이다 — 그대로 만들면 서버가 8202로 거절한다.
    cy.contains("투표 만들기").should("not.exist");
  });

  it("casts a vote and lands on the results screen", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    openSubmission();

    // 방 화면(배너·카드)도 같은 문구를 갖고 있어 반드시 다이얼로그 안으로 좁혀서 조작한다.
    cy.get(SUBMISSION).within(() => {
      // 시간 선택지는 서버가 meetAt만 주고 표시 문구는 FE가 만든다.
      cy.contains("6월 13일 토요일 오후 7시").should("be.visible");

      cy.contains("홍대 카페거리").click();
      cy.contains("6월 13일 토요일 오후 7시").click();
      cy.contains("button", "투표하기").click();
    });

    cy.wait("@castVote").its("request.body").should("deep.equal", {
      placeIds: [302],
      timeIds: [311],
    });

    // 제출 직후 결과 화면으로 이어진다. 내 표가 반영돼 3/4가 된다.
    cy.get(RESULTS, { timeout: 8000 }).within(() => {
      cy.contains("3/4 투표").should("be.visible");
      cy.contains("강남역 스타벅스").should("be.visible");
    });
  });

  /*
   * Figma 2153:33126 — 시간도 장소처럼 '+ 새로운 시간 추가하기' 행 하나만 보인다.
   * 피커를 처음부터 펼쳐 두면 남의 투표에 들어온 멤버에게 '날짜 선택'이 선택지처럼 떠 있다.
   */
  it("keeps the time pickers folded until a member chooses to add a time", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    openSubmission();

    cy.get(SUBMISSION).within(() => {
      cy.contains("날짜 선택").should("not.exist");
      cy.contains("시간 선택").should("not.exist");

      cy.contains("button", "새로운 시간 추가하기").click();
      // 라벨 위를 투명한 네이티브 인풋이 덮고 있어 visible 이 아니라 존재로 본다.
      cy.contains("날짜 선택").should("exist");
      cy.contains("시간 선택").should("exist");

      cy.get('input[aria-label="추가할 시간 옵션 날짜"]').type("2026-06-20", { force: true });
      cy.get('input[aria-label="추가할 시간 옵션 시간"]').type("18:00", { force: true });
      cy.contains("button", "새로운 시간 추가하기").click();
    });

    cy.wait("@addTimeOption").its("request.body").should("deep.equal", {
      meetAt: "2026-06-20 18:00:00",
    });

    // 추가된 시간이 선택지로 붙고 피커는 다시 접힌다.
    cy.get(SUBMISSION).within(() => {
      cy.contains("6월 20일 토요일 오후 6시").should("be.visible");
      cy.contains("날짜 선택").should("not.exist");
      cy.contains("button", "새로운 시간 추가하기").should("be.visible");
    });
  });

  /** 제출 화면에서 한 표를 던지고 결과 화면이 뜰 때까지 기다린다. */
  function castOneVote() {
    openSubmission();
    cy.get(SUBMISSION).within(() => {
      cy.contains("홍대 카페거리").click();
      cy.contains("6월 13일 토요일 오후 7시").click();
      cy.contains("button", "투표하기").click();
    });
    cy.wait("@castVote");
  }

  it("lets the vote creator close the vote early", () => {
    cy.mockApi({ openVoteOverrides: { createdBy: 1 } });
    // 기본 테스트 토큰엔 숫자 회원 ID 가 없어 '내가 만든 투표'를 판정할 수 없다. 1번으로 로그인한다.
    cy.login({ accessToken: `e30.${btoa(JSON.stringify({ sub: "1", exp: 4102444800 }))}.test` });
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    castOneVote();

    // 전원이 투표하기 전 중간 마감은 투표를 만든 사람만 한다.
    cy.get(RESULTS, { timeout: 8000 }).contains("button", "투표 마감하기").click();
    cy.wait("@closeVote");
    cy.get(RESULTS).find('[aria-label="뒤로가기"]').click();
    // 마감 배너는 진행 중 배너와 같은 카드다(Figma 4.2.4 [2232:40174]). 강남역·6/13 이 2:1 로 확정된다.
    cy.contains("만남 투표 결과가 확정됐어요").should("be.visible");
    cy.contains("button", "확인하기").click();

    // 마감되면 진행 중 액션이 사라진다.
    cy.get(RESULTS).within(() => {
      cy.contains("button", "투표 마감하기").should("not.exist");
      cy.contains("button", "다시 투표하기").should("not.exist");
    });
  });

  it("hides the close button from members who did not create the vote", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    castOneVote();

    cy.get(RESULTS, { timeout: 8000 }).within(() => {
      cy.contains("3/4 투표").should("be.visible");
      cy.contains("button", "다시 투표하기").should("be.visible");
      cy.contains("button", "투표 마감하기").should("not.exist");
    });
  });

  it("closes the vote automatically once every member has voted", () => {
    // 나만 남은 상태 — 내 표가 마지막 표다. 만든 사람이 아니어도 자동 마감된다.
    cy.mockApi({ openVoteOverrides: { votedCount: 3 } });
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    castOneVote();

    cy.wait("@closeVote");
    cy.get(RESULTS).find('[aria-label="뒤로가기"]').click();
    cy.contains("만남 투표 결과가 확정됐어요", { timeout: 8000 }).should("be.visible");
    cy.contains("button", "확인하기").should("be.visible");
    cy.contains("만남 투표 진행 중").should("not.exist");
  });

  /*
   * 마감된 투표는 채팅방에 `VOTE_CLOSED:{id}` SYSTEM 메시지를 남기고, 그 메시지가
   * 결과 카드를 그린다(Figma 4.2.4). 목업에 이미 마감된 투표 40번과 그 메시지를
   * 심어 두었다 — 방금 마감한 투표로 확인하려면 STOMP 푸시가 필요한데 목업엔 없다.
   */
  it("renders the closed vote as a result card in the room", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    // 장소·시간 모두 단독 1위라 '확정' 카드다.
    cy.contains("투표 결과가 확정됐어요!", { timeout: 8000 }).should("be.visible");
    cy.contains("성수 카페거리").should("be.visible");
    cy.contains("6월 7일 일요일 오후 2시").should("be.visible");

    // 예전의 한 줄 안내로 떨어지지 않는다.
    cy.contains("만남 투표가 마감됐어요.").should("not.exist");
  });

  /*
   * 동표로 끝난 투표(39번)는 확정 카드가 아니라 순위 목록 카드가 된다(Figma 2232:40125).
   * 서버는 승자를 정하지 않고, 동표는 그대로 동표로 남는다 — 재투표·확정 절차는 없다.
   */
  it("renders a tied vote as a ranked result card", () => {
    cy.visit("/chat/group/3");
    cy.wait("@getRoomVotes");

    cy.contains("투표가 동표로 마감됐어요", { timeout: 8000 })
      .scrollIntoView()
      .should("be.visible");
    // 동표 둘이 입력 순서대로 1·2번으로 나열된다.
    cy.contains("망원 한강공원").should("exist");
    cy.contains("이태원 루프탑").should("exist");
  });
});
