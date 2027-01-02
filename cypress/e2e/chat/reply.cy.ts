/**
 * 채팅 답장(인용). 서버 계약은 STOMP SEND 의 parentMessageId, 메시지 payload 의 parentMessage,
 * 원문 건너뛰기용 GET messages?cursor=&fromMessageId= 이다. 픽스처는 src/mocks/replyData.ts 와 같은 장면이다.
 * Cypress 에는 STOMP 서버가 없어서 가짜 소켓이 SEND 프레임을 모으고 서버처럼 메시지로 되돌려 준다.
 */

/** getMyMemberId 가 1 을 읽는 토큰. 픽스처의 "나"(memberId 1)다. */
const MEMBER_1_TOKEN = `e30.${btoa(JSON.stringify({ sub: "1", exp: 4102444800 }))}.test`;

const KEYBOARD_HEIGHT = 300;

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

type SentFrame = {
  content: string;
  messageType: string;
  parentMessageId?: number;
  mentions?: { memberId: number; start: number; end: number }[];
};

type EchoSocket = { sent: SentFrame[] };

/** 가짜 STOMP 소켓. CONNECT 에 CONNECTED 로 답하고, SEND 는 모아 두었다가 메시지로 되돌려 준다. */
function installEchoSocket(
  win: Cypress.AUTWindow,
  roomId: number,
  quotableMessages: FixtureMessage[],
  socket: EchoSocket,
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

    private push(payload: object) {
      this.onmessage?.({
        data: `MESSAGE\nsubscription:${this.subscription}\nmessage-id:m-${Date.now()}\ndestination:/sub/chat/rooms/${roomId}\n\n${JSON.stringify(payload)}\0`,
      });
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
      socket.sent.push(body);
      const parent = quotableMessages.find((message) => message.id === body.parentMessageId);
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
        mentions: body.mentions ?? [],
      };
      setTimeout(() => this.push(echo), 0);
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

/** 손가락으로 dx·dy 만큼 끌었다 놓는다. 중간 지점을 한 번 거쳐 방향이 먼저 정해지게 한다. */
function swipe(selector: string, dx: number, dy = 0) {
  const at = (ratio: number) => ({
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: 300 + dx * ratio,
    clientY: 300 + dy * ratio,
    force: true,
  });
  cy.get(selector).trigger("pointerdown", { ...at(0), button: 0 });
  cy.get(selector).trigger("pointermove", at(0.3));
  cy.get(selector).trigger("pointermove", at(1));
  cy.get(selector).trigger("pointerup", at(1));
}

/** iOS 앱에서 키보드가 뜰 때 오는 네이티브 이벤트를 흉내 낸다. */
function showNativeKeyboard() {
  cy.window().then((win) => {
    const showEvent = new win.Event("keyboardWillShow");
    Object.defineProperty(showEvent, "keyboardHeight", { value: KEYBOARD_HEIGHT });
    win.dispatchEvent(showEvent);
  });
}

function expectMenuAboveKeyboard() {
  cy.window().then((win) => {
    cy.get('[data-cy="message-action-sheet"] [role="menuitem"]')
      .last()
      .should(($lastItem) => {
        expect($lastItem[0].getBoundingClientRect().bottom).to.be.at.most(win.innerHeight - KEYBOARD_HEIGHT);
      });
  });
}

function rowOf(messageId: number) {
  return `[data-chat-message-id="${messageId}"]`;
}

function bubbleOf(messageId: number) {
  return `${rowOf(messageId)} [data-cy="chat-bubble"]`;
}

function quoteOf(messageId: number) {
  return `${rowOf(messageId)} [data-cy="chat-reply-quote"]`;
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

  function visitRoom(path: string, roomId: number, fixture: ReplyFixture): EchoSocket {
    const socket: EchoSocket = { sent: [] };
    mockReplyMessages(roomId, fixture);
    cy.visit(path, {
      onBeforeLoad(win) {
        installEchoSocket(win, roomId, [...fixture.messages, ...fixture.archive], socket);
        cy.stub(win.navigator.clipboard, "writeText").as("clipboardWrite").resolves();
      },
    });
    cy.wait("@replyMessages");
    cy.get(quoteOf(fixture.messages[0].id), { timeout: 8000 }).should("exist");
    return socket;
  }

  describe("1:1", () => {
    const visitOneOnOne = () => visitRoom("/chat/one-on-one/1", 1, oneOnOne);

    it("답장 말풍선 위에 원문 인용을 그린다", () => {
      visitOneOnOne();

      cy.get(quoteOf(31)).should("contain", "나에게 답장").and("contain", "반갑습니다! 주말에 시간 괜찮으세요?");
      cy.get(quoteOf(32)).should("contain", "사진").find("img").should("have.attr", "src", "/assets/avatar/m3.png");
      cy.get(quoteOf(33)).should("contain", "수민에게 답장").and("contain", "반려견 이름을 짓는다면?");
      cy.get(quoteOf(34)).should("contain", "나에게 답장");
      cy.get(`${rowOf(34)} img[alt="보낸 이미지"]`).should("exist");
    });

    it("길게 눌러 답장하면 다음 글에 parentMessageId 가 실리고 답장 바가 비워진다", () => {
      const socket = visitOneOnOne();

      longPress(bubbleOf(30));
      cy.get('[data-cy="message-action-copy"]').should("contain", "복사");
      cy.get('[data-cy="message-action-reply"]').click();

      cy.get('[data-cy="message-action-sheet"]').should("not.exist");
      cy.get('[data-cy="chat-reply-bar"]').should("contain", "수민에게 답장").and("contain", "안녕하세요, 반가워요!");
      cy.get("textarea[data-chat-composer]").should("have.focus").type("저도 반가워요");
      cy.get('img[alt="전송"]').click();

      cy.wrap(socket.sent).should((frames) => {
        expect(frames.at(-1)).to.deep.equal({ content: "저도 반가워요", messageType: "TEXT", parentMessageId: 30 });
      });
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
      cy.get(quoteOf(101)).should("contain", "안녕하세요, 반가워요!");
    });

    it("사진 원문에 답하면 답장 바 오른쪽에 썸네일이 있고, 여러 장이면 첫 장에만 parentMessageId 가 실린다", () => {
      const socket = visitOneOnOne();

      longPress(bubbleOf(29));
      cy.get('[data-cy="message-action-copy"]').should("not.exist");
      cy.get('[data-cy="message-action-reply"]').click();
      cy.get('[data-cy="chat-reply-bar"]').should("contain", "나에게 답장").and("contain", "사진");
      cy.get('[data-cy="chat-reply-bar-thumbnail"]')
        .should("have.attr", "src", "/assets/avatar/m3.png")
        .next()
        .should("have.attr", "aria-label", "답장 취소");

      cy.get('input[type="file"]').selectFile(
        [
          { contents: Cypress.Buffer.from("a"), fileName: "a.png", mimeType: "image/png" },
          { contents: Cypress.Buffer.from("b"), fileName: "b.png", mimeType: "image/png" },
        ],
        { force: true },
      );

      cy.wrap(socket.sent).should((frames) => {
        expect(frames).to.have.length(2);
        expect(frames[0]).to.deep.equal({ content: "chat/1/cy-key-0", messageType: "IMAGE", parentMessageId: 29 });
        expect(frames[1]).to.deep.equal({ content: "chat/1/cy-key-1", messageType: "IMAGE" });
      });
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
    });

    it("복사하면 글을 클립보드에 넣고 토스트를 띄운다", () => {
      visitOneOnOne();

      cy.get(bubbleOf(31)).rightclick();
      cy.get('[data-cy="message-action-copy"]').click();

      cy.get("@clipboardWrite").should("have.been.calledWith", "토요일 오후 괜찮아요!");
      cy.contains("복사했어요.").should("be.visible");
    });

    it("키보드가 떠 있으면 메뉴가 키보드 바로 위에 뜬다", () => {
      visitOneOnOne();

      showNativeKeyboard();
      longPress(bubbleOf(31));
      expectMenuAboveKeyboard();
    });

    it("이미 답장하려던 메시지에 다시 답장을 눌러도 입력창 포커스가 유지된다", () => {
      visitOneOnOne();

      for (let count = 0; count < 2; count += 1) {
        longPress(bubbleOf(30));
        cy.get('[data-cy="message-action-reply"]').click();
        cy.get('[data-cy="message-action-sheet"]').should("not.exist");
        cy.get("textarea[data-chat-composer]").should("have.focus");
      }
    });

    it("이미 불러온 원문은 다시 조회하지 않고 옮겨 강조한다", () => {
      visitOneOnOne();

      cy.get(quoteOf(31)).click();
      cy.get(rowOf(28)).should("have.attr", "data-highlighted", "true").and("be.visible");
      // 내 말풍선은 띠와 같은 색이라 테두리로 보인다.
      cy.get(bubbleOf(28)).should("have.css", "box-shadow").and("not.eq", "none");
      cy.get("@replyMessages.all").then((calls) => {
        const urls = (calls as unknown as { request: { url: string } }[]).map((call) => call.request.url);
        expect(urls.some((url) => url.includes("fromMessageId"))).to.equal(false);
      });
    });

    it("불러오지 않은 원문은 fromMessageId 로 받아 와 강조한다", () => {
      visitOneOnOne();

      cy.get(rowOf(5)).should("not.exist");
      cy.get(quoteOf(34)).click();

      cy.wait("@fromMessageRange").its("request.url").should((url: string) => {
        const params = new URL(url).searchParams;
        // cursor 는 지금 불러온 가장 오래된 메시지(질문 카드 26)다.
        expect(params.get("cursor")).to.equal("26");
        expect(params.get("fromMessageId")).to.equal("5");
      });
      cy.get(rowOf(5)).should("have.attr", "data-highlighted", "true").and("be.visible");
      cy.get(rowOf(5), { timeout: 4000 }).should("not.have.attr", "data-highlighted");
    });

    it("원문을 끝내 못 찾으면 토스트로 알린다", () => {
      visitRoom("/chat/one-on-one/1", 1, { ...oneOnOne, archive: [] });

      cy.get(quoteOf(34)).click();
      cy.contains("원문을 찾을 수 없어요.").should("be.visible");
    });

    it("보낼 수 없는 방(개방 전)에서는 입력창이 잠기고 밀기·메뉴로 답장할 수 없다", () => {
      cy.fixture("chat-rooms.json").then((rooms: Record<string, unknown>[]) => {
        cy.intercept("GET", "**/api/**/chat/rooms", {
          statusCode: 200,
          body: {
            success: true,
            data: rooms.map((room) =>
              room.roomId === 1
                ? { ...room, status: "SCHEDULED", opensAt: "2026-06-08 00:00:00", expiresAt: "2026-06-11 00:00:00" }
                : room,
            ),
          },
        }).as("scheduledRooms");
      });
      visitOneOnOne();
      cy.wait("@scheduledRooms");

      cy.get("textarea[data-chat-composer]").should("be.disabled");
      swipe(bubbleOf(30), -100);
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
      longPress(bubbleOf(30));
      cy.get('[data-cy="message-action-copy"]').should("be.visible");
      cy.get('[data-cy="message-action-reply"]').should("not.exist");
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
    });

    it("왼쪽으로 문턱 넘게 밀면 그 메시지에 답장한다", () => {
      visitOneOnOne();

      swipe(bubbleOf(30), -100);
      cy.get('[data-cy="chat-reply-bar"]').should("contain", "수민에게 답장").and("contain", "안녕하세요, 반가워요!");
      cy.get("textarea[data-chat-composer]").should("have.focus");
      // 놓으면 제자리로 돌아온다.
      cy.get(rowOf(30)).should(($row) => {
        expect($row[0].style.transform).to.equal("");
        expect($row[0]).not.to.have.attr("data-swiping");
      });
    });

    it("길게 누른 뒤 밀어도 답장 바가 생기지 않는다", () => {
      visitOneOnOne();

      const touch = (x: number) => ({ pointerId: 1, pointerType: "touch", isPrimary: true, clientX: x, clientY: 300, force: true });
      cy.get(bubbleOf(30)).trigger("pointerdown", { ...touch(300), button: 0 });
      cy.wait(600);
      cy.get('[data-cy="message-action-sheet"]').should("be.visible");
      cy.get(bubbleOf(30)).trigger("pointermove", touch(270));
      cy.get(bubbleOf(30)).trigger("pointermove", touch(200));
      cy.get(bubbleOf(30)).trigger("pointerup", touch(200));
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
      cy.get('[data-cy="message-action-sheet"]').should("be.visible");
    });

    it("짧게 밀거나 세로로 끌면 답장하지 않는다", () => {
      visitOneOnOne();

      swipe(bubbleOf(30), -30);
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
      swipe(bubbleOf(30), -8, 80);
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
      swipe(bubbleOf(30), 100);
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
    });
  });

  describe("그룹", () => {
    const visitGroup = () => visitRoom("/chat/group/3", 3, group);

    it("참여자를 태그해 답장하고 이메일에는 추천을 띄우지 않는다", () => {
      const socket = visitGroup();
      longPress(bubbleOf(42));
      cy.get('[data-cy="message-action-reply"]').click();
      cy.get("textarea").type("test@수");
      cy.get('[aria-label="태그할 참여자"]').should("not.exist");
      cy.get("textarea").clear().type("안녕 @수");
      cy.contains("button", "@수민").click();
      cy.get("textarea").should("have.value", "안녕 @수민 ").type("반가워요");
      cy.get('img[alt="전송"]').click();
      cy.wrap(socket.sent).should((frames) => {
        expect(frames.at(-1)).to.deep.equal({
          content: "안녕 @수민 반가워요", messageType: "TEXT", parentMessageId: 42,
          mentions: [{ memberId: 2, start: 3, end: 6 }],
        });
      });
      cy.get(bubbleOf(101)).should("contain.text", "안녕 @수민 반가워요");
      cy.get(bubbleOf(101)).find("strong").should("have.text", "@수민");
    });

    it("고른 태그는 앞 글을 고치면 따라 옮기고, 직접 친 @닉네임은 태그로 보내지 않는다", () => {
      const socket = visitGroup();
      cy.get("textarea").type("@수");
      cy.contains("button", "@수민").click();
      cy.get("textarea").type("봐요{moveToStart}  저기 ");
      cy.get('img[alt="전송"]').click();
      cy.wrap(socket.sent).should((frames) => {
        expect(frames.at(-1)).to.deep.equal({
          content: "저기 @수민 봐요", messageType: "TEXT", mentions: [{ memberId: 2, start: 3, end: 6 }],
        });
      });
      cy.get("textarea").should("have.value", "").type("@수민 안녕");
      cy.get('img[alt="전송"]').click();
      cy.wrap(socket.sent).should((frames) => {
        expect(frames.at(-1)).to.deep.equal({ content: "@수민 안녕", messageType: "TEXT" });
      });
      cy.get(bubbleOf(102)).should("contain.text", "@수민 안녕").find("strong").should("not.exist");
    });

    it("인용에 원문 보낸 사람의 닉네임과 사진 썸네일을 그린다", () => {
      visitGroup();

      cy.get(quoteOf(47))
        .should("contain", "수민에게 답장")
        .and("contain", "사진")
        .find("img")
        .should("have.attr", "src", "/assets/avatar/f3.png");
      cy.get(quoteOf(48)).should("contain", "수민에게 답장").and("contain", "반가워요! 이번 주말 시간 어떠세요?");
    });

    it("SYSTEM 메시지는 길게 눌러도 메뉴가 없다", () => {
      visitGroup();

      cy.get(rowOf(43)).should("contain", "대화방에서 나갔어요.");
      cy.get(`${rowOf(43)} [data-cy="chat-bubble"]`).should("not.exist");
      longPress(rowOf(43));
      cy.get(rowOf(43)).rightclick();
      cy.get('[data-cy="message-action-sheet"]').should("not.exist");
    });

    it("길게 눌러 답장하면 parentMessageId 가 실린다", () => {
      const socket = visitGroup();

      longPress(bubbleOf(42));
      cy.get('[data-cy="message-action-reply"]').click();
      cy.get('[data-cy="chat-reply-bar"]').should("contain", "수민에게 답장").and("contain", "다들 안녕하세요!");
      cy.get("textarea[data-chat-composer]").type("반가워요!");
      cy.get('img[alt="전송"]').click();

      cy.wrap(socket.sent).should((frames) => {
        expect(frames.at(-1)).to.deep.equal({ content: "반가워요!", messageType: "TEXT", parentMessageId: 42 });
      });
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
    });

    it("키보드가 떠 있으면 메뉴가 키보드 바로 위에 뜬다", () => {
      visitGroup();

      showNativeKeyboard();
      longPress(bubbleOf(42));
      expectMenuAboveKeyboard();
    });

    it("밀어서 답장하고, SYSTEM 메시지는 밀어도 아무 일이 없다", () => {
      visitGroup();

      swipe(rowOf(43), -100);
      cy.get('[data-cy="chat-reply-bar"]').should("not.exist");
      swipe(bubbleOf(42), -100);
      cy.get('[data-cy="chat-reply-bar"]').should("contain", "수민에게 답장").and("contain", "다들 안녕하세요!");
    });

    it("불러오지 않은 원문으로 건너뛰어 강조한다", () => {
      visitGroup();

      cy.get(quoteOf(49)).click();
      cy.wait("@fromMessageRange").its("request.url").should("include", "fromMessageId=12");
      cy.get(rowOf(12)).should("have.attr", "data-highlighted", "true").and("be.visible");
    });
  });
});
