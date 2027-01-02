describe("chat read receipts", () => {
  beforeEach(() => {
    cy.clockPeriod("CHATTING");
    cy.mockApi();
    cy.login({
      accessToken: `e30.${btoa(JSON.stringify({ sub: "1", exp: 4102444800 }))}.test`,
    });
  });

  [
    { route: "one-on-one", roomId: 1, count: 1 },
    { route: "group", roomId: 3, count: 3 },
  ].forEach(({ route, roomId, count }) => {
    it(`${route}: 재입장 시 읽은 위치를 표시하고 최신 메시지로 이동한다`, () => {
      const latestButton = '[aria-label="최신 메시지로 이동"]';
      const list = '[data-cy="message-list"]';
      cy.fixture("chat-messages.json").then((page) => {
        const messages = Array.from({ length: 24 }, (_, index) => ({
          ...page.messages[0],
          id: 50 - index,
          roomId,
          senderId: 2,
          content: `대화 ${50 - index}`,
          messageType: "TEXT",
          imageUrl: null,
        }));
        const showPage = (start: number, myLastReadMessageId: number | null) => {
          cy.intercept("GET", `**/api/**/chat/rooms/${roomId}/messages*`, {
            success: true,
            data: { messages: messages.slice(start), nextCursor: null, myLastReadMessageId },
          });
        };
        showPage(3, null);
        cy.visit(`/chat/${route}/${roomId}`);
        cy.wait("@markChatAsRead").its("request.body.lastReadMessageId").should("eq", 47);
        cy.contains("여기까지 읽었어요").should("not.exist");
        // 다른 기기에서 읽었어도 서버 읽음 위치를 따른다.
        showPage(0, 47);
        cy.reload();
        cy.wrap(showPage).as("showPage");
      });
      cy.wait("@markChatAsRead").its("request.body.lastReadMessageId").should("eq", 50);
      cy.contains("여기까지 읽었어요").should("be.visible")
        .prev().should("have.attr", "data-chat-message-id", "47");
      cy.get(latestButton).should("not.exist");
      cy.get(list).scrollTo("top");
      cy.get(latestButton).should("be.visible").click();
      cy.get(latestButton).should("not.exist");
      cy.contains("대화 50").should("be.visible");
      cy.window().its("scrollY").should("eq", 0);
      cy.get<(start: number, lastRead: number | null) => void>("@showPage").then((showPage) => showPage(0, 50));
      cy.reload();
      cy.contains("대화 50").should("be.visible");
      cy.contains("여기까지 읽었어요").should("not.exist");
    });

    it(`${route}: 읽은 위치가 첫 페이지 밖이면 그 자리까지 불러와 구분선을 긋는다`, () => {
      cy.fixture("chat-messages.json").then((page) => {
        const message = (id: number) => ({
          ...page.messages[0], id, roomId, senderId: 2, content: `대화 ${id}`, messageType: "TEXT", imageUrl: null,
        });
        const range = (from: number, to: number) =>
          Array.from({ length: to - from + 1 }, (_, index) => message(to - index));
        cy.intercept("GET", `**/api/**/chat/rooms/${roomId}/messages*`, (req) => {
          const fromMessageId = new URL(req.url).searchParams.get("fromMessageId");
          if (fromMessageId) req.alias = "readRange";
          req.reply({
            success: true,
            data: fromMessageId
              ? { messages: range(20, 30), nextCursor: 20, myLastReadMessageId: 20 }
              : { messages: range(31, 60), nextCursor: 31, myLastReadMessageId: 20 },
          });
        });
      });
      cy.visit(`/chat/${route}/${roomId}`);
      cy.wait("@readRange").its("request.url").should("contain", "fromMessageId=20").and("contain", "cursor=31");
      cy.contains("여기까지 읽었어요").should("be.visible")
        .prev().should("have.attr", "data-chat-message-id", "20");
      cy.get('[aria-label="최신 메시지로 이동"]').should("be.visible");
    });

    it(`${route}: updates only the READ interval without adding chat bubbles`, () => {
      let deliver: (payload: object) => void = () => { throw new Error("socket not subscribed"); };
      let subscribed = false;
      cy.fixture("chat-messages.json").then((page) => {
        const ownMessage = page.messages.find((message: { senderId: number }) => message.senderId === 1);
        cy.intercept("GET", `**/api/**/chat/rooms/${roomId}/messages*`, {
          body: {
            success: true,
            data: {
              messages: [43, 42, 41, 40].map((id) => ({
                ...ownMessage, id, roomId, messageType: "TEXT",
                content: `읽음 테스트 ${id}`, imageUrl: null, unreadCount: count,
              })),
              nextCursor: null,
            },
          },
        }).as("readMessages");
      });
      cy.visit(`/chat/${route}/${roomId}`, {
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
                  data: `MESSAGE\nsubscription:${subscription}\nmessage-id:read\ndestination:/sub/chat/rooms/${roomId}\n\n${JSON.stringify(payload)}\0`,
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
      cy.wait("@readMessages");
      cy.get(`[aria-label="안 읽은 사람 ${count}명"]`).should("have.length", 4);
      cy.wrap(null).should(() => expect(subscribed).to.equal(true));
      cy.then(() => deliver({
        type: "READ", roomId, memberId: 2,
        previousLastReadMessageId: null, lastReadMessageId: 40,
      }));
      cy.get(`[aria-label="안 읽은 사람 ${count}명"]`).should("have.length", 3);
      cy.then(() => deliver({
        type: "READ", roomId, memberId: 2,
        previousLastReadMessageId: 40, lastReadMessageId: 42,
      }));
      cy.get(`[aria-label="안 읽은 사람 ${count}명"]`).should("have.length", 1);
      if (count > 1) cy.get(`[aria-label="안 읽은 사람 ${count - 1}명"]`).should("have.length", 3);
      cy.contains("읽음 테스트 43").should("be.visible");
      cy.contains("Invalid Date").should("not.exist");
      cy.contains("READ").should("not.exist");
      cy.wait("@markChatAsRead").its("request.body").should("deep.equal", { lastReadMessageId: 43 });
    });
  });

  it("one-on-one: my own READ lowers the partner's bubbles too", () => {
    let deliver: (payload: object) => void = () => { throw new Error("socket not subscribed"); };
    let subscribed = false;
    cy.fixture("chat-messages.json").then((page) => {
      const partnerMessage = page.messages.find((message: { senderId: number }) => message.senderId !== 1);
      cy.intercept("GET", "**/api/**/chat/rooms/1/messages*", {
        body: {
          success: true,
          data: {
            messages: [41, 40].map((id) => ({
              ...partnerMessage, id, roomId: 1, messageType: "TEXT",
              content: `상대 메시지 ${id}`, imageUrl: null, unreadCount: 1,
            })),
            nextCursor: null,
          },
        },
      }).as("partnerMessages");
    });
    cy.visit("/chat/one-on-one/1", {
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
                data: `MESSAGE\nsubscription:${subscription}\nmessage-id:read\ndestination:/sub/chat/rooms/1\n\n${JSON.stringify(payload)}\0`,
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
    cy.wait("@partnerMessages");
    cy.get('[aria-label="안 읽은 사람 1명"]').should("have.length", 2);
    cy.wrap(null).should(() => expect(subscribed).to.equal(true));
    // 서버는 내 READ 도 방 토픽으로 돌려준다(memberId 1 = 나).
    cy.then(() => deliver({
      type: "READ", roomId: 1, memberId: 1,
      previousLastReadMessageId: null, lastReadMessageId: 41,
    }));
    cy.get('[aria-label="안 읽은 사람 1명"]').should("not.exist");
  });

  it("one-on-one: a resume page fetched before my read does not bring the badge back", () => {
    let deliver: (payload: object) => void = () => { throw new Error("socket not subscribed"); };
    let connect: () => void = () => { throw new Error("socket not connecting"); };
    let subscribed = false;
    let connected = false;
    cy.fixture("chat-messages.json").then((page) => {
      const partnerMessage = page.messages.find((message: { senderId: number }) => message.senderId !== 1);
      // 연결 뒤에 오는 조회가 리줌이다(dev 는 StrictMode 라 첫 조회가 두 번 나간다).
      // 리줌 응답은 읽음 전에 찍힌 값(1)을 들고 READ 보다 늦게 온다.
      cy.intercept("GET", "**/api/**/chat/rooms/1/messages*", (req) => {
        req.alias = connected ? "resumePage" : "initialPage";
        req.reply({
          delay: connected ? 1000 : 0,
          body: {
            success: true,
            data: {
              messages: [{
                ...partnerMessage, id: 41, roomId: 1, messageType: "TEXT",
                // 본문을 바꿔 리줌 응답이 화면에 반영된 때를 알 수 있게 한다.
                content: connected ? "상대 메시지 41 (리줌)" : "상대 메시지 41",
                imageUrl: null, unreadCount: 1,
              }],
              nextCursor: null,
            },
          },
        });
      });
    });
    cy.visit("/chat/one-on-one/1", {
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
              connect = () => {
                connected = true;
                this.onmessage?.({ data: "CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0" });
              };
            }
            if (frame.startsWith("SUBSCRIBE")) {
              const subscription = frame.match(/\nid:([^\n]+)/)?.[1];
              deliver = (payload) => this.onmessage?.({
                data: `MESSAGE\nsubscription:${subscription}\nmessage-id:read\ndestination:/sub/chat/rooms/1\n\n${JSON.stringify(payload)}\0`,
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
    cy.wait("@initialPage");
    cy.get('[aria-label="안 읽은 사람 1명"]').should("have.length", 1);
    // 첫 페이지를 받은 뒤에 연결돼야 resumeFrom 이 돈다.
    cy.then(() => connect());
    cy.wrap(null).should(() => expect(subscribed).to.equal(true));
    cy.then(() => deliver({
      type: "READ", roomId: 1, memberId: 1,
      previousLastReadMessageId: null, lastReadMessageId: 41,
    }));
    cy.get('[aria-label="안 읽은 사람 1명"]').should("not.exist");
    cy.wait("@resumePage");
    cy.contains("상대 메시지 41 (리줌)").should("be.visible");
    cy.get('[aria-label="안 읽은 사람 1명"]').should("not.exist");
  });
});
