/**
 * 채팅 답장(인용). 서버 계약: STOMP SEND 에 parentMessageId, 메시지 payload 에 parentMessage,
 * 원문 건너뛰기는 GET messages?cursor=&fromMessageId=. 픽스처는 src/mocks/replyData.ts 와 같은 장면이다.
 * Cypress 에는 STOMP 서버가 없어 가짜 소켓이 SEND 프레임을 모으고, 서버처럼 메시지로 되돌려 준다.
 */

/** getMyMemberId 가 1 을 읽는 토큰 — 픽스처의 "나"(memberId 1). */
const MEMBER_1_TOKEN = `e30.${btoa(JSON.stringify({ sub: "1", exp: 4102444800 }))}.test`;

type FixtureMessage = {
  id: number;
  senderId: number | null;
  messageType: string;
  content: string;
  imageUrl: string | null;
};

type ReplyFixture = {
  messages: FixtureMessage[];
  nextCursor: number | null;
  /** 첫 페이지에 없고 fromMessageId 조회로만 나오는 메시지. */
  archive: FixtureMessage[];
};

type SentFrame = { content: string; messageType: string; parentMessageId?: number };

/** 가짜 STOMP 소켓. CONNECT 에 CONNECTED 로 답하고, SEND 는 모아 두었다가 메시지로 되돌려 준다. */
function installEchoSocket(
  win: Cypress.AUTWindow,
  roomId: number,
  known: FixtureMessage[],
  sent: SentFrame[],
) {
  const OriginalWebSocket = win.WebSocket;
  let nextId = 100;

  class ChatSocket {
    readyState = 1;
    binaryType = "arraybuffer";
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    private subscription = "";

    constructor() {
      setTimeout(() => this.onopen?.(), 0);
    }

    send(frame: string) {
      if (frame.startsWith("CONNECT")) {
        setTimeout(() => this.onmessage?.({ data: "CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0" }), 0);
        return;
      }
      if (frame.startsWith("SUBSCRIBE")) {
        this.subscription = frame.match(/\nid:([^\n]+)/)?.[1] ?? "";
        return;
      }
      if (!frame.startsWith("SEND")) return;

      const body = JSON.parse(frame.slice(frame.indexOf("\n\n") + 2).replace(/\0$/, "")) as SentFrame;
      sent.push(body);
      const parent = known.find((message) => message.id === body.parentMessageId);
      nextId += 1;
      const echo = {
        id: nextId,
        roomId,
        senderId: 1,
        messageType: body.messageType,
        content: body.content,
        imageUrl: body.messageType === "IMAGE" ? "/assets/avatar/m1.png" : null,
        unreadCount: 1,
        createdAt: "2026-06-06 11:00:00",
        parentMessage: parent
          ? {
              id: parent.id,
              senderId: parent.senderId,
              messageType: parent.messageType,
              content: parent.content,
              imageUrl: parent.imageUrl,
            }
          : null,
      };
      setTimeout(
        () =>
          this.onmessage?.({
            data: `MESSAGE\nsubscription:${this.subscription}\nmessage-id:echo-${nextId}\ndestination:/sub/chat/rooms/${roomId}\n\n${JSON.stringify(echo)}\0`,
          }),
        0,
      );
    }

    close() {
      this.readyState = 3;
    }
  }

  win.WebSocket = new Proxy(OriginalWebSocket, {
    construct(target, args) {
      return String(args[0]).endsWith("/ws") ? new ChatSocket() : Reflect.construct(target, args);
    },
  });
}

/** 첫 페이지는 픽스처, fromMessageId 조회는 archive 에서 구간을 잘라 준다. */
function mockReplyMessages(roomId: number, fixture: ReplyFixture) {
  cy.intercept("GET", `**/api/**/chat/rooms/${roomId}/messages*`, (req) => {
    const url = new URL(req.url);
    const cursor = url.searchParams.get("cursor");
    const fromMessageId = url.searchParams.get("fromMessageId");
    if (!cursor) {
      req.reply({ success: true, data: { messages: fixture.messages, nextCursor: fixture.nextCursor } });
      return;
    }
    if (fromMessageId) req.alias = "fromMessageRange";
    const range = fixture.archive.filter(
      (message) =>
        message.id < Number(cursor) && (!fromMessageId || message.id >= Number(fromMessageId)),
    );
    req.reply({ success: true, data: { messages: range, nextCursor: null } });
  }).as("replyMessages");
}

/** 손가락으로 600ms 누르고 뗀다(LONG_PRESS_DELAY_MS 500). */
function longPress(selector: string) {
  cy.get(selector).trigger("pointerdown", { button: 0, pointerType: "touch", clientX: 10, clientY: 10 });
  cy.wait(600);
  // 메뉴가 뜨면 시트가 말풍선을 덮는다. 실제 터치도 손을 떼는 이벤트는 처음 누른 요소로 간다.
  cy.get(selector).trigger("pointerup", { pointerType: "touch", force: true });
}

/** 말풍선(롱프레스 대상)은 행의 data-chat-message-id 안쪽, 시간 표시가 아닌 쪽이다. */
function bubbleOf(messageId: number) {
  return `[data-chat-message-id="${messageId}"] [data-cy="chat-bubble"]`;
}

describe("chat reply", () => {
  let oneOnOne: ReplyFixture;
  let group: ReplyFixture;

  before(() => {
    cy.fixture("chat-reply-messages.json").then((data: ReplyFixture) => {
      oneOnOne = data;
    });
    cy.fixture("group-chat-reply-messages.json").then((data: ReplyFixture) => {
      group = data;
    });
  });

  beforeEach(() => {
    cy.clockPeriod("CHATTING");
    cy.mockApi();
    cy.login({ accessToken: MEMBER_1_TOKEN });
  });

  function visitOneOnOne(sent: SentFrame[] = []) {
    mockReplyMessages(1, oneOnOne);
    cy.visit("/chat/one-on-one/1", {
      onBeforeLoad(win) {
        installEchoSocket(win, 1, [...oneOnOne.messages, ...oneOnOne.archive], sent);
        cy.stub(win.navigator.clipboard, "writeText").as("clipboardWrite").resolves();
      },
    });
    cy.wait("@replyMessages");
    cy.contains("수민", { timeout: 8000 }).should("be.visible");
  }

  it("1:1: 답장 말풍선 위에 원문 인용을 그린다", () => {
    visitOneOnOne();

    // 내 글에 온 답장 — "나에게 답장" + 원문 한 줄.
    cy.get('[data-chat-message-id="31"] [data-cy="chat-reply-quote"]')
      .should("contain", "나에게 답장")
      .and("contain", "반갑습니다! 주말에 시간 괜찮으세요?");
    // 사진 원문 — "사진" + 썸네일.
    cy.get('[data-chat-message-id="32"] [data-cy="chat-reply-quote"]')
      .should("contain", "사진")
      .find("img")
      .should("have.attr", "src", "/assets/avatar/m3.png");
    // 상대의 질문 카드에 단 내 답장 — 카드 문항이 미리보기다.
    cy.get('[data-chat-message-id="33"] [data-cy="chat-reply-quote"]')
      .should("contain", "수민에게 답장")
      .and("contain", "반려견 이름을 짓는다면?");
    // 사진 답장도 인용을 얹는다.
    cy.get('[data-chat-message-id="34"] [data-cy="chat-reply-quote"]').should("contain", "나에게 답장");
    cy.get('[data-chat-message-id="34"] img[alt="보낸 이미지"]').should("exist");

    // 이미 불러온 원문은 다시 조회하지 않고 옮겨 강조만 한다.
    cy.get('[data-chat-message-id="31"] [data-cy="chat-reply-quote"]').click();
    cy.get('[data-chat-message-id="28"]')
      .should("have.attr", "data-highlighted", "true")
      .and("be.visible");
    cy.get("@replyMessages.all").then((calls) => {
      const urls = (calls as unknown as { request: { url: string } }[]).map((call) => call.request.url);
      expect(urls.some((url) => url.includes("fromMessageId"))).to.equal(false);
    });
  });

  it("1:1: 길게 눌러 답장하면 다음 글에 parentMessageId 가 실리고 답장 바가 비워진다", () => {
    const sent: SentFrame[] = [];
    visitOneOnOne(sent);

    longPress(bubbleOf(30));
    cy.get('[data-cy="message-action-sheet"]').should("be.visible");
    cy.get('[data-cy="message-action-copy"]').should("contain", "복사");
    cy.get('[data-cy="message-action-reply"]').click();

    cy.get('[data-cy="message-action-sheet"]').should("not.exist");
    cy.get('[data-cy="chat-reply-bar"]')
      .should("contain", "수민에게 답장")
      .and("contain", "안녕하세요, 반가워요!");
    cy.get('textarea[data-chat-composer]').should("have.focus").type("저도 반가워요");
    cy.get('img[alt="전송"]').click();

    cy.wrap(sent).should((frames) => {
      expect(frames.at(-1)).to.deep.equal({
        content: "저도 반가워요",
        messageType: "TEXT",
        parentMessageId: 30,
      });
    });
    cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
    // 서버가 돌려준 답장은 인용과 함께 그려진다.
    cy.get('[data-chat-message-id="101"] [data-cy="chat-reply-quote"]').should(
      "contain",
      "안녕하세요, 반가워요!",
    );
  });

  it("1:1: 사진 여러 장으로 답장하면 첫 장에만 parentMessageId 가 실린다", () => {
    const sent: SentFrame[] = [];
    visitOneOnOne(sent);

    longPress(bubbleOf(29));
    // 사진은 복사할 게 없어 답장만 있다.
    cy.get('[data-cy="message-action-copy"]').should("not.exist");
    cy.get('[data-cy="message-action-reply"]').click();
    cy.get('[data-cy="chat-reply-bar"]').should("contain", "나에게 답장").and("contain", "사진");

    cy.get('input[type="file"]').selectFile(
      [
        { contents: Cypress.Buffer.from("a"), fileName: "a.png", mimeType: "image/png" },
        { contents: Cypress.Buffer.from("b"), fileName: "b.png", mimeType: "image/png" },
      ],
      { force: true },
    );

    cy.wrap(sent).should((frames) => {
      expect(frames).to.have.length(2);
      expect(frames[0]).to.deep.equal({ content: "chat/1/cy-key-0", messageType: "IMAGE", parentMessageId: 29 });
      expect(frames[1]).to.deep.equal({ content: "chat/1/cy-key-1", messageType: "IMAGE" });
    });
    cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
  });

  it("1:1: 복사하면 글을 클립보드에 넣고 토스트를 띄운다", () => {
    visitOneOnOne();

    cy.get(bubbleOf(31)).rightclick();
    cy.get('[data-cy="message-action-copy"]').click();

    cy.get("@clipboardWrite").should("have.been.calledWith", "토요일 오후 괜찮아요!");
    cy.contains("복사했어요.").should("be.visible");
  });

  it("1:1: 불러오지 않은 원문은 fromMessageId 로 받아 와 강조한다", () => {
    visitOneOnOne();

    cy.get('[data-chat-message-id="5"]').should("not.exist");
    cy.get('[data-chat-message-id="34"] [data-cy="chat-reply-quote"]').click();

    cy.wait("@fromMessageRange").its("request.url").should((url: string) => {
      const params = new URL(url).searchParams;
      // cursor 는 지금 불러온 가장 오래된 메시지(질문 카드 26)다.
      expect(params.get("cursor")).to.equal("26");
      expect(params.get("fromMessageId")).to.equal("5");
    });
    cy.get('[data-chat-message-id="5"]')
      .should("have.attr", "data-highlighted", "true")
      .and("be.visible");
    // 1.5초 뒤 강조가 풀린다.
    cy.get('[data-chat-message-id="5"]', { timeout: 4000 }).should("not.have.attr", "data-highlighted");
  });

  it("1:1: 원문을 끝내 못 찾으면 토스트로 알린다", () => {
    mockReplyMessages(1, { ...oneOnOne, archive: [] });
    cy.visit("/chat/one-on-one/1");
    cy.wait("@replyMessages");

    cy.get('[data-chat-message-id="34"] [data-cy="chat-reply-quote"]', { timeout: 8000 }).click();
    cy.contains("원문을 찾을 수 없어요.").should("be.visible");
  });

  it("그룹: 인용·답장이 같은 방식으로 동작하고 SYSTEM 메시지에는 메뉴가 없다", () => {
    const sent: SentFrame[] = [];
    mockReplyMessages(3, group);
    cy.visit("/chat/group/3", {
      onBeforeLoad(win) {
        installEchoSocket(win, 3, [...group.messages, ...group.archive], sent);
      },
    });
    cy.wait("@replyMessages");

    cy.get('[data-chat-message-id="47"] [data-cy="chat-reply-quote"]', { timeout: 8000 })
      .should("contain", "에게 답장")
      .and("contain", "사진")
      .find("img")
      .should("have.attr", "src", "/assets/avatar/f3.png");

    // SYSTEM(MEMBER_LEFT)은 길게 눌러도, 우클릭해도 메뉴가 없다.
    cy.get('[data-chat-message-id="43"]').rightclick();
    cy.get('[data-chat-message-id="43"]').trigger("pointerdown", { button: 0, pointerType: "touch" });
    cy.wait(600);
    cy.get('[data-chat-message-id="43"]').trigger("pointerup", { pointerType: "touch" });
    cy.get('[data-cy="message-action-sheet"]').should("not.exist");

    longPress(bubbleOf(42));
    cy.get('[data-cy="message-action-reply"]').click();
    cy.get('[data-cy="chat-reply-bar"]').should("contain", "다들 안녕하세요!");
    cy.get('textarea[data-chat-composer]').type("반가워요!");
    cy.get('img[alt="전송"]').click();
    cy.wrap(sent).should((frames) => {
      expect(frames.at(-1)).to.deep.equal({ content: "반가워요!", messageType: "TEXT", parentMessageId: 42 });
    });
    cy.get('[data-cy="chat-reply-bar"]').should("not.exist");

    // 불러오지 않은 원문(12)으로 건너뛴다.
    cy.get('[data-chat-message-id="49"] [data-cy="chat-reply-quote"]').click();
    cy.get('[data-chat-message-id="12"]')
      .should("have.attr", "data-highlighted", "true")
      .and("be.visible");
  });
});
