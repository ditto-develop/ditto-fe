/**
 * 퀴즈 결과 댓글(IMP-4, ditto-server #432). 결과 화면 한 줄(QC-01), 댓글 화면(QC-02), ⋯ 메뉴(QC-03),
 * 작성자 프로필(QC-04), 답글 알림 스위치(QC-05), 기록 탭 줄·탭 점(QC-06), 내 댓글 화면(QC-07),
 * 공감한 사람 말풍선(ditto-fe #78).
 * 기록 상세는 records-tab.cy.ts 와 같은 마감된 퀴즈셋 41 을 쓴다.
 *
 * comments-4203.json 의 첫 댓글: 105 내 댓글, 101 새벽산책(답글 102·103), 104 커피홀릭, 106 지워진 댓글(답글 107),
 * 120 볼 수 없는 댓글(답글 121).
 */

type Envelope = { success: boolean; data: unknown; error?: { code: string; message: string; statusCode: number } };

const COMMENTS_PATH = "/records/comments/?quizSetId=41&quizId=4203";
const COMMENTS_URL = "**/api/v1/quiz-history/41/quizzes/4203/comments*";
const WRITE_URL = "**/api/v1/quiz-history/41/quizzes/4203/comments";
const LOAD_TIMEOUT = { timeout: 15000 };

const MY_COMMENT = 105;
const DAWN_COMMENT = 101;
const COFFEE_COMMENT = 104;
const DELETED_COMMENT = 106;
const UNAVAILABLE_COMMENT = 120;

function envelope(data: unknown): Envelope {
  return { success: true, data };
}

function failure(code: string, message: string, statusCode: number): Envelope {
  return { success: false, data: null, error: { code, message, statusCode } };
}

/** 첫 댓글 하나와 그 답글들을 담은 칸. */
function thread(commentId: number) {
  return cy.get(`[data-comment-id="${commentId}"]`).closest('[data-testid="quiz-comment"]');
}

function composerWarning() {
  return cy.get('[data-testid="quiz-comment-composer"] [role="alert"]');
}

/** useLongPress 의 500ms 보다 길게 누른 뒤 뗀다. 말풍선 바깥 막이 칩을 덮어 뗀 이벤트는 force 로 보낸다. */
function longPress(subject: Cypress.Chainable<JQuery<HTMLElement>>) {
  subject.trigger("pointerdown", { button: 0, clientX: 10, clientY: 10 });
  cy.wait(600);
  subject.trigger("pointerup", { force: true }).trigger("click", { force: true });
}

/** 웃겨요 칩 아래에 정한 만큼(px) 자리를 남기고 말풍선을 연다. 빈 목록까지 그려진 뒤에 돌아온다. */
function openEmptyReactorsWithRoomBelow(roomBelow: number) {
  cy.intercept("GET", `**/api/v1/quiz-comments/${COFFEE_COMMENT}/reactions`, envelope([])).as("getReactors");

  cy.visit(COMMENTS_PATH);
  cy.wait("@getComments", LOAD_TIMEOUT);
  cy.get('[data-testid="quiz-comment-question"]').should("be.visible");

  thread(COFFEE_COMMENT).find('[aria-label="웃겨요 9"]').then(([chip]) => {
    chip.style.scrollMarginBottom = `${roomBelow}px`;
    chip.scrollIntoView({ block: "end" });
  });
  longPress(thread(COFFEE_COMMENT).find('[aria-label="웃겨요 9"]'));
  cy.wait("@getReactors");
  cy.contains("아직 공감한 사람이 없어요").should("be.visible");
}

const DAWN_REACTORS = [
  {
    type: "ME_TOO",
    emoji: "🙌",
    label: "나도요",
    reactors: [{ nickname: "커피홀릭", profileImageUrl: null, isMe: false }],
  },
  {
    type: "TOUCHING",
    emoji: "🥹",
    label: "뭉클해요",
    reactors: [
      { nickname: "구름", profileImageUrl: null, isMe: true },
      { nickname: null, profileImageUrl: null, isMe: false },
    ],
  },
];

function createdComment(overrides: Record<string, unknown>) {
  return {
    commentId: 200,
    parentCommentId: null,
    status: "NORMAL",
    content: "",
    author: { memberId: 1, nickname: "나", profileImageUrl: null },
    authorChoice: { choiceId: 42032, content: "새벽 2시" },
    isMine: true,
    createdAt: "2026-10-29 12:00:00",
    reactions: [],
    replies: [],
    ...overrides,
  };
}

function mockCommentApi() {
  cy.fixture("records/quiz-history-closed.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-history/41", envelope(data)).as("getQuizRecord41");
  });
  cy.fixture("quiz-comment/summaries-41.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-history/41/comment-summaries", envelope(data)).as("getSummaries");
  });
  cy.fixture("quiz-comment/comments-4203.json").then((data: unknown) => {
    cy.intercept("GET", COMMENTS_URL, envelope(data)).as("getComments");
  });
  cy.fixture("quiz-comment/author-profile-501.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-comments/*/author-profile", envelope(data)).as("getAuthorProfile");
  });
  cy.intercept("PUT", "**/api/v1/quiz-comments/*/seen", envelope(null)).as("markSeen");
}

function mockEmptyComments(alias: string) {
  cy.fixture("quiz-comment/comments-empty.json").then((data: unknown) => {
    cy.intercept("GET", COMMENTS_URL, envelope(data)).as(alias);
  });
}

describe("퀴즈 결과 댓글", () => {
  beforeEach(() => {
    cy.mockApi();
    mockCommentApi();
    cy.login();
  });

  it("QC-01 결과 화면 문항 아래에 공감·댓글 수 한 줄을 그리고 댓글 화면으로 간다", () => {
    cy.visit("/records/41");
    cy.wait(["@getQuizRecord41", "@getSummaries"], LOAD_TIMEOUT);

    cy.get('[data-testid="record-result"]').eq(0).within(() => {
      cy.get('[data-testid="quiz-comment-summary"]').should("contain.text", "🙌").and("contain.text", "5");
      cy.contains("button", "댓글 2개 보기").should("be.visible");
    });
    cy.get('[data-testid="record-result"]').eq(1).within(() => {
      cy.contains("아직 댓글이 없어요").should("be.visible");
      cy.contains("button", "첫 댓글 남기기").should("be.visible");
    });
    // 댓글은 있는데 공감이 0 이면 왼쪽을 비운다.
    cy.get('[data-testid="record-result"]').eq(3).within(() => {
      cy.get('[data-testid="quiz-comment-summary"]').should("not.contain.text", "아직");
      cy.contains("button", "댓글 3개 보기").should("be.visible");
    });

    cy.get('[data-testid="record-result"]').eq(2).contains("button", "댓글 6개 보기").click();
    cy.location("pathname").should("match", /^\/records\/comments\/?$/);
    cy.location("search").should("contain", "quizSetId=41").and("contain", "quizId=4203").and("contain", "from=result");
  });

  it("QC-02 질문·비율, 댓글·답글, 고른 답, 지워진 자리와 볼 수 없는 자리를 그린다", () => {
    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    cy.contains("이야기").should("be.visible");
    cy.get('[data-testid="quiz-comment-question"]').within(() => {
      cy.contains("시간이 멈춘다면 그 시각은?");
      cy.get('[aria-current="true"]').should("contain.text", "새벽 2시");
    });
    cy.contains("댓글 8").should("be.visible");

    cy.get('[data-testid="quiz-comment"]').should("have.length", 5);
    thread(DAWN_COMMENT).within(() => {
      cy.contains("새벽산책");
      cy.contains("아무도 나를 찾지 않는 시간이라 좋아요");
      cy.get('[aria-label="나도요 7"]').should("be.visible");
      cy.get('[data-testid="quiz-comment-reply"]').should("have.length", 2);
      cy.get('[data-testid="quiz-comment-reply"]').eq(0).should("contain.text", "오후 3시");
    });
    thread(DELETED_COMMENT).should("contain.text", "삭제된 댓글이에요");
    thread(UNAVAILABLE_COMMENT).should("contain.text", "볼 수 없는 댓글이에요").and("contain.text", "저도 그렇게 생각해요");
    cy.contains("닉네임과 프로필, 내 답이 함께 보여요").should("be.visible");
  });

  it("QC-02 공감을 고르면 켜고, 칩을 다시 누르면 끈다", () => {
    cy.intercept("PUT", "**/api/v1/quiz-comments/104/reactions/CURIOUS", envelope([
      { type: "FUNNY", emoji: "😂", label: "웃겨요", count: 9, reactedByMe: false },
      { type: "CURIOUS", emoji: "👀", label: "궁금해요", count: 1, reactedByMe: true },
    ])).as("react");
    cy.intercept("DELETE", "**/api/v1/quiz-comments/104/reactions/CURIOUS", envelope([
      { type: "FUNNY", emoji: "😂", label: "웃겨요", count: 9, reactedByMe: false },
    ])).as("unreact");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(COFFEE_COMMENT).within(() => {
      cy.get('[aria-label="공감 남기기"]').click();
      cy.get('[data-testid="quiz-comment-reaction-picker"]').contains("궁금해요").click();
    });
    cy.wait("@react");
    thread(COFFEE_COMMENT).find('[aria-label="궁금해요 1"]').should("have.attr", "aria-pressed", "true").click();
    cy.wait("@unreact");
    thread(COFFEE_COMMENT).find('[aria-label="궁금해요 1"]').should("not.exist");
  });

  it("QC-02 댓글을 남기면 요청 키를 실어 보내고 맨 위에 붙인다", () => {
    let body: { content?: string; requestId?: string; parentCommentId?: number } = {};
    cy.intercept("POST", WRITE_URL, (req) => {
      body = req.body;
      req.reply(envelope(createdComment({ content: req.body.content })));
    }).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    cy.contains("button", "남기기").should("be.disabled");
    cy.get('[aria-label="댓글 입력"]').should("have.attr", "placeholder", "왜 이 답을 골랐어요?").type("밤공기가 좋아서요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    cy.then(() => {
      expect(body.content).to.equal("밤공기가 좋아서요");
      expect(body.requestId).to.be.a("string").and.have.length.greaterThan(0);
      expect(body.parentCommentId).to.equal(undefined);
    });
    cy.get('[data-testid="quiz-comment"]').first().should("contain.text", "밤공기가 좋아서요");
    cy.contains("댓글 9").should("be.visible");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "");
  });

  it("QC-02 실패한 댓글을 다시 보내면 같은 요청 키를 쓴다", () => {
    const requestIds: string[] = [];
    let attempt = 0;
    cy.intercept("POST", WRITE_URL, (req) => {
      requestIds.push(req.body.requestId);
      attempt += 1;
      // 서버가 저장하고도 응답이 실패로 돌아온 경우. 다시 보내도 같은 키라 서버가 중복을 막는다.
      if (attempt === 1) {
        req.reply(failure("COMMON_500", "서버 오류", 500));
        return;
      }
      req.reply(envelope(createdComment({ content: req.body.content })));
    }).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    cy.get('[aria-label="댓글 입력"]').type("다시 보내요");
    cy.contains("button", "남기기").click();
    composerWarning().should("have.text", "댓글을 남기지 못했어요. 다시 시도해 주세요.");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "다시 보내요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    cy.then(() => {
      expect(requestIds).to.have.length(2);
      expect(requestIds[1]).to.equal(requestIds[0]);
    });
    composerWarning().should("not.exist");
    cy.contains("닉네임과 프로필, 내 답이 함께 보여요").should("be.visible");
  });

  it("QC-02 답글 달기는 그 댓글에 답글로 보내고, 취소하면 첫 댓글로 돌아간다", () => {
    let body: { parentCommentId?: number } = {};
    cy.intercept("POST", WRITE_URL, (req) => {
      body = req.body;
      req.reply(envelope(createdComment({ commentId: 201, parentCommentId: COFFEE_COMMENT, content: req.body.content })));
    }).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(DAWN_COMMENT).contains("button", "답글 달기").click();
    cy.contains("새벽산책님에게 답글").should("be.visible");
    cy.contains("button", "취소").click();
    cy.contains("새벽산책님에게 답글").should("not.exist");

    thread(COFFEE_COMMENT).contains("button", "답글 달기").click();
    cy.get('[aria-label="답글 입력"]').should("have.attr", "placeholder", "답글을 남겨보세요").type("저도요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    cy.then(() => expect(body.parentCommentId).to.equal(COFFEE_COMMENT));
    thread(COFFEE_COMMENT).find('[data-testid="quiz-comment-reply"]').should("contain.text", "저도요");
  });

  it("QC-02 답글을 쓰는 사이 원 댓글이 지워졌으면 알리고 목록을 새로 받아 답글 모드를 풀고, 다른 답글을 고르면 경고를 지운다", () => {
    cy.intercept("POST", WRITE_URL, failure("8404", "삭제된 댓글이에요.", 404)).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(COFFEE_COMMENT).contains("button", "답글 달기").click();
    cy.get('[aria-label="답글 입력"]').type("늦었나요");
    cy.fixture("quiz-comment/comments-4203.json").then((data: { comments: Array<{ commentId: number }> }) => {
      const withoutCoffee = { ...data, comments: data.comments.filter((c) => c.commentId !== COFFEE_COMMENT) };
      cy.intercept("GET", COMMENTS_URL, envelope(withoutCoffee)).as("getAfterDelete");
    });
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    cy.wait("@getAfterDelete");
    composerWarning().should("have.text", "삭제된 댓글이에요");
    cy.get('[data-testid="quiz-comment-composer"]').contains("button", "취소").should("not.exist");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "늦었나요");

    thread(DAWN_COMMENT).contains("button", "답글 달기").click();
    composerWarning().should("not.exist");
    cy.contains("새벽산책님에게 답글").should("be.visible");
  });

  it("QC-02 연락처·링크·금칙어는 보내지 않고 입력을 둔 채 경고한다", () => {
    cy.intercept("POST", WRITE_URL, cy.spy().as("writeSpy"));

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    cy.get('[aria-label="댓글 입력"]').type("제 번호는 010-1234-5678이에요");
    cy.contains("button", "남기기").click();
    composerWarning().should("have.text", "연락처나 링크, 부적절한 표현은 남길 수 없어요");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "제 번호는 010-1234-5678이에요");
    cy.get("@writeSpy").should("not.have.been.called");

    cy.get('[aria-label="댓글 입력"]').type(" ");
    cy.contains("닉네임과 프로필, 내 답이 함께 보여요").should("be.visible");
  });

  it("QC-02 너무 자주 쓰면 입력을 둔 채 안내 줄에 '조금 뒤에 다시 남겨주세요'를 띄우고, 다시 입력하면 원래 안내로 돌린다", () => {
    cy.intercept("POST", WRITE_URL, failure("8405", "조금 뒤에 다시 남겨주세요.", 429)).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    cy.get('[aria-label="댓글 입력"]').type("또 남겨요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    composerWarning().should("have.text", "조금 뒤에 다시 남겨주세요");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "또 남겨요");

    cy.get('[aria-label="댓글 입력"]').type("!");
    composerWarning().should("not.exist");
    cy.contains("닉네임과 프로필, 내 답이 함께 보여요").should("be.visible");
  });

  it("QC-02 답글을 쓰다 실패해도 취소할 수 있고, 취소하면 경고도 지운다", () => {
    cy.intercept("POST", WRITE_URL, failure("8405", "조금 뒤에 다시 남겨주세요.", 429)).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(COFFEE_COMMENT).contains("button", "답글 달기").click();
    cy.get('[aria-label="답글 입력"]').type("저도요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    composerWarning().should("have.text", "조금 뒤에 다시 남겨주세요");
    cy.get('[data-testid="quiz-comment-composer"]').contains("button", "취소").click();
    composerWarning().should("not.exist");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "저도요");
  });

  it("QC-03 남의 댓글 ⋯ 메뉴에서 신고하면 댓글 신고로 보내고 마치면 댓글 화면으로 돌아온다", () => {
    let report: Record<string, unknown> = {};
    cy.intercept("POST", /\/user-reports$/, (req) => {
      report = req.body;
      req.reply(envelope({ id: 77 }));
    }).as("createReport");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(DAWN_COMMENT).find('[aria-label="댓글 메뉴"]').first().click();
    cy.get('[data-testid="quiz-comment-menu"]').within(() => {
      cy.contains("새벽산책님의 댓글");
      cy.contains("24시간 안에 확인하고 조치해요");
      cy.contains("서로 댓글이 보이지 않고 매칭도 되지 않아요");
      cy.contains("button", "신고하기").click();
    });

    cy.location("pathname").should("match", /^\/report\/?$/);
    cy.location("search").should("contain", "source=quiz-comment").and("contain", `quizCommentId=${DAWN_COMMENT}`);
    cy.wait("@getAuthorProfile");
    cy.contains("새벽산책").should("be.visible");
    cy.contains("부적절한 행동").click();
    cy.contains("button", "신고하기").click();
    cy.wait("@createReport");
    cy.then(() => {
      expect(report.source).to.equal("quiz-comment");
      expect(report.quizCommentId).to.equal(DAWN_COMMENT);
      expect(report.reportedMemberId).to.equal(501);
    });

    cy.contains("button", "확인").click();
    cy.location("pathname").should("match", /^\/records\/comments\/?$/);
  });

  it("QC-03 차단하기는 확인을 받고 차단한 뒤 목록을 새로 받는다", () => {
    let blocked: unknown = null;
    cy.intercept("POST", "**/api/v1/users/me/blocks", (req) => {
      blocked = req.body;
      req.reply(envelope(null));
    }).as("block");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(COFFEE_COMMENT).find('[aria-label="댓글 메뉴"]').click();
    cy.contains("button", "차단하기").click();
    cy.contains("커피홀릭님을 차단할까요?").should("be.visible");
    // ⋯ 메뉴는 닫혔고 확인 창의 버튼만 남는다.
    cy.contains("button", "차단하기").click();
    cy.wait("@block");
    cy.then(() => expect(blocked).to.deep.equal({ memberId: 502 }));
    cy.contains("커피홀릭님을 차단했어요").should("be.visible");
    cy.wait("@getComments");
  });

  it("QC-03 내 댓글 ⋯ 메뉴에서 지우면 '댓글을 지웠어요'를 띄우고 목록에서 뺀다", () => {
    cy.intercept("DELETE", `**/api/v1/quiz-comments/${MY_COMMENT}`, envelope(null)).as("delete");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    thread(MY_COMMENT).find('[aria-label="댓글 메뉴"]').click();
    cy.get('[data-testid="quiz-comment-menu"]').within(() => {
      cy.contains("신고하기").should("not.exist");
      cy.contains("button", "지우기").click();
    });
    cy.wait("@delete");
    cy.contains("댓글을 지웠어요").should("be.visible");
    cy.contains("잠이 안 와서 늘 그 시간에 깨어 있어요").should("not.exist");
    cy.contains("댓글 7").should("be.visible");
  });

  it("내가 누른 공감 칩을 길게 누르면 그 종류를 누른 사람을 말풍선으로 보이고, 공감은 꺼지지 않는다", () => {
    cy.fixture("quiz-comment/comments-4203.json").then((data: { comments: { commentId: number; reactions: { type: string; reactedByMe: boolean }[] }[] }) => {
      const dawn = data.comments.find((comment) => comment.commentId === DAWN_COMMENT);
      const touching = dawn?.reactions.find((reaction) => reaction.type === "TOUCHING");
      if (touching) touching.reactedByMe = true;
      cy.intercept("GET", COMMENTS_URL, envelope(data)).as("getComments");
    });
    cy.intercept("GET", `**/api/v1/quiz-comments/${DAWN_COMMENT}/reactions`, envelope(DAWN_REACTORS)).as("getReactors");
    cy.intercept("DELETE", "**/api/v1/quiz-comments/*/reactions/*", cy.spy().as("unreactSpy"));

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    longPress(thread(DAWN_COMMENT).find('[aria-label="뭉클해요 3"]'));
    cy.wait("@getReactors");
    cy.get('[data-testid="quiz-comment-reactors"]').within(() => {
      cy.contains("뭉클해요 2");
      cy.get('[data-testid="quiz-comment-reactor"]').should("have.length", 2);
      cy.get('[data-testid="quiz-comment-reactor"]').eq(0).should("contain", "구름").and("contain", "나");
      cy.get('[data-testid="quiz-comment-reactor"]').eq(1).should("contain", "탈퇴한 회원").and("not.contain", "나");
      cy.contains("커피홀릭").should("not.exist");
    });
    cy.get("@unreactSpy").should("not.have.been.called");
    thread(DAWN_COMMENT).find('[aria-label="뭉클해요 3"]').should("have.attr", "aria-pressed", "true");

    cy.get("body").click(10, 500);
    cy.get('[data-testid="quiz-comment-reactors"]').should("not.exist");
  });

  it("말풍선은 댓글 본문을 가리지 않게 칩 아래에 뜬다", { scrollBehavior: false }, () => {
    openEmptyReactorsWithRoomBelow(250);

    cy.get('[data-testid="quiz-comment-reactors"]').then(([bubble]) => {
      const chip = bubble.parentElement as HTMLElement;
      expect(bubble.getBoundingClientRect().top).to.be.greaterThan(chip.getBoundingClientRect().bottom);
    });
  });

  it("입력창 바로 위 칩이라 아래에 자리가 없으면 말풍선이 위로 뜬다", { scrollBehavior: false }, () => {
    openEmptyReactorsWithRoomBelow(0);

    cy.get('[data-testid="quiz-comment-reactors"]').then(([bubble]) => {
      const chip = bubble.parentElement as HTMLElement;
      expect(bubble.getBoundingClientRect().bottom).to.be.lessThan(chip.getBoundingClientRect().top);
    });
  });

  it("불러오는 동안 위로 뜬 말풍선은 받은 내용이 짧아도 위에 남는다", { scrollBehavior: false }, () => {
    openEmptyReactorsWithRoomBelow(120);

    cy.get('[data-testid="quiz-comment-reactors"]').then(([bubble]) => {
      const chip = bubble.parentElement as HTMLElement;
      expect(bubble.getBoundingClientRect().bottom).to.be.lessThan(chip.getBoundingClientRect().top);
    });
  });

  it("지웠거나 가린 댓글이면 말풍선에 삭제된 댓글이라고 알리고 Escape 로 닫는다", () => {
    cy.intercept(
      "GET",
      `**/api/v1/quiz-comments/${COFFEE_COMMENT}/reactions`,
      failure("8404", "삭제된 댓글이에요.", 404),
    ).as("getReactors");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    longPress(thread(COFFEE_COMMENT).find('[aria-label="웃겨요 9"]'));
    cy.wait("@getReactors");
    cy.get('[data-testid="quiz-comment-reactors"]').should("contain", "삭제된 댓글이에요");
    cy.get("body").type("{esc}");
    cy.get('[data-testid="quiz-comment-reactors"]').should("not.exist");
  });

  it("연 사이에 그 종류 공감이 모두 취소됐으면 아직 공감한 사람이 없다고 알린다", () => {
    cy.intercept("GET", `**/api/v1/quiz-comments/${COFFEE_COMMENT}/reactions`, envelope([])).as("getReactors");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    longPress(thread(COFFEE_COMMENT).find('[aria-label="웃겨요 9"]'));
    cy.wait("@getReactors");
    cy.get('[data-testid="quiz-comment-reactors"]')
      .should("contain", "웃겨요 0")
      .and("contain", "아직 공감한 사람이 없어요");
  });

  it("볼 수 없는 댓글이면 말풍선에 볼 수 없는 댓글이라고 알린다", () => {
    cy.intercept(
      "GET",
      `**/api/v1/quiz-comments/${COFFEE_COMMENT}/reactions`,
      failure("8407", "볼 수 없는 댓글이에요.", 403),
    ).as("getReactors");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    longPress(thread(COFFEE_COMMENT).find('[aria-label="웃겨요 9"]'));
    cy.wait("@getReactors");
    cy.get('[data-testid="quiz-comment-reactors"]').should("contain", "볼 수 없는 댓글이에요");
  });

  it("QC-04 아바타를 누르면 작성자 프로필 시트를, 내 아바타는 프로필 탭을 연다", () => {
    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);

    cy.get('[aria-label="새벽산책 프로필"]').first().click();
    cy.wait("@getAuthorProfile");
    cy.get('[data-testid="quiz-comment-author"]').within(() => {
      cy.contains("새벽산책");
      cy.contains("30~34세 · 여성 · 서울 · 디자인");
      cy.contains("4.3");
      cy.contains("매일 밤 30분씩 걷기 시작한 것");
      cy.contains("대화가 시작되면").should("not.exist");
      cy.contains("button", "닫기").click();
    });
    cy.get('[data-testid="quiz-comment-author"]').should("not.exist");

    cy.get('[aria-label="나 프로필"]').click();
    cy.location("pathname").should("match", /^\/profile\/?$/);
  });

  it("QC-07 결과 화면에서 들어와도 내가 참여한 대화만 본 것으로 남긴다", () => {
    const seenUrls: string[] = [];
    cy.intercept("PUT", "**/api/v1/quiz-comments/*/seen", (req) => {
      seenUrls.push(req.url);
      req.reply(envelope(null));
    }).as("markSeen");

    cy.visit(`${COMMENTS_PATH}&from=result`);
    cy.wait("@getComments", LOAD_TIMEOUT);
    cy.wait("@markSeen");
    cy.then(() => {
      expect(seenUrls).to.have.length(1);
      expect(seenUrls[0]).to.contain(`/quiz-comments/${MY_COMMENT}/seen`);
    });
  });

  it("알림으로 연 댓글이 지워졌으면 '삭제된 댓글이에요'를 알린다", () => {
    mockEmptyComments("getEmpty");
    cy.visit(`${COMMENTS_PATH}&commentId=999`);
    cy.wait("@getEmpty", LOAD_TIMEOUT);
    cy.contains("삭제된 댓글이에요").should("be.visible");
  });

  it("알림으로 연 댓글이 찾을 페이지 밖이면 지워졌다고 알리지 않는다", () => {
    // 지워진 댓글 자리(106)도 같은 문구라 빼고 본다.
    cy.fixture("quiz-comment/comments-4203.json").then((data: { comments: Array<{ commentId: number }> }) => {
      const comments = data.comments.filter((c) => c.commentId !== DELETED_COMMENT);
      cy.intercept("GET", COMMENTS_URL, envelope({ ...data, comments, nextCursor: 1 })).as("getEndless");
    });
    cy.visit(`${COMMENTS_PATH}&commentId=999`);
    cy.wait("@getEndless", LOAD_TIMEOUT);
    cy.contains("이야기").should("be.visible");
    cy.get('[data-testid="quiz-comment"]').should("have.length", 4);
    cy.contains("삭제된 댓글이에요").should("not.exist");
  });

  it("QC-02 댓글이 없으면 빈 화면 문구를 보인다", () => {
    mockEmptyComments("getEmpty");
    cy.visit(COMMENTS_PATH);
    cy.wait("@getEmpty", LOAD_TIMEOUT);
    cy.contains("아직 댓글이 없어요").should("be.visible");
    cy.contains("왜 그 답을 골랐는지 먼저 들려주세요").should("be.visible");
  });
});

describe("내가 남긴 댓글", () => {
  beforeEach(() => {
    cy.mockApi();
    mockCommentApi();
    cy.fixture("quiz-comment/my-comments.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/users/me/quiz-comments?*", envelope(data)).as("getMyComments");
    });
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments/new-reaction-count", envelope({ count: 3 })).as("getNewCount");
    cy.intercept("PUT", "**/api/v1/users/me/quiz-comments/seen", envelope(null)).as("markAllSeen");
    cy.fixture("records/quiz-history.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/quiz-history", envelope(data)).as("getQuizRecords");
    });
    cy.login();
  });

  it("QC-06 기록 탭에 줄과 탭 점을 보이고 내 댓글 화면으로 간다", () => {
    cy.visit("/records");
    cy.wait(["@getQuizRecords", "@getMyComments", "@getNewCount"], LOAD_TIMEOUT);

    cy.get('[data-testid="records-tab-dot"]').should("exist");
    cy.get('[data-testid="my-quiz-comments-entry"]').should("contain.text", "내가 남긴 댓글").and("contain.text", "새 반응 3").click();
    cy.location("pathname").should("match", /^\/records\/my-comments\/?$/);
  });

  it("QC-06 새 반응이 99 를 넘으면 99+ 로 줄인다", () => {
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments/new-reaction-count", envelope({ count: 120 })).as("getMany");
    cy.visit("/records");
    cy.wait(["@getQuizRecords", "@getMany"], LOAD_TIMEOUT);
    cy.get('[data-testid="my-quiz-comments-entry"]').should("contain.text", "새 반응 99+");
  });

  it("QC-07 칸마다 주·질문, 내 답, 새 반응, 답글 맥락을 보인다", () => {
    cy.visit("/records/my-comments");
    cy.wait("@getMyComments", LOAD_TIMEOUT);

    cy.get('[data-testid="my-quiz-comment"]').should("have.length", 4);
    cy.get('[data-testid="my-quiz-comment"]').eq(0).within(() => {
      cy.contains("그룹 · 10월 4주차");
      cy.contains("시간이 멈춘다면 그 시각은?");
      cy.contains("내 답 · 새벽 2시");
      cy.contains("새 답글 1 · 새 공감 2");
      cy.contains("커피홀릭");
      cy.contains("답글 1");
    });
    cy.get('[data-testid="my-quiz-comment"]').eq(1).should("contain.text", "새벽산책님 댓글에 남긴 답글").and("not.contain.text", "새 답글");
    cy.get('[data-testid="my-quiz-comment"]').eq(2).should("contain.text", "삭제된 댓글에 남긴 답글");
    cy.get('[data-testid="my-quiz-comment"]').eq(3).should("contain.text", "운영 정책에 따라 가려진 댓글이에요");
  });

  it("QC-07 칸을 누르면 그 대화를 열고, 뒤로 오면 새 반응 표시가 남아 있다", () => {
    cy.intercept("PUT", "**/api/v1/users/me/quiz-comments/seen", cy.spy().as("markAllSeenSpy"));
    cy.visit("/records/my-comments");
    cy.wait("@getMyComments", LOAD_TIMEOUT);

    cy.get('[data-testid="my-quiz-comment"]').eq(0).click();
    cy.location("search").should("contain", `commentId=${MY_COMMENT}`).and("contain", "from=my_comments");
    cy.wait("@getComments", LOAD_TIMEOUT);
    cy.get("@markAllSeenSpy").should("not.have.been.called");

    cy.go("back");
    cy.location("pathname").should("match", /^\/records\/my-comments\/?$/);
    cy.get('[data-testid="my-quiz-comment"]').eq(0).should("contain.text", "새 답글 1 · 새 공감 2");
  });

  it("QC-07 내 댓글 화면을 떠나면 모두 본 것으로 남기고 기록 탭으로 돌아간다", () => {
    cy.visit("/records");
    cy.wait(["@getQuizRecords", "@getMyComments"], LOAD_TIMEOUT);
    cy.get('[data-testid="my-quiz-comments-entry"]').click();
    cy.get('[data-testid="my-quiz-comment"]').should("have.length", 4);
    cy.go("back");
    cy.wait("@markAllSeen");
    cy.location("pathname").should("match", /^\/records\/?$/);
  });

  it("QC-07 남긴 댓글이 없으면 빈 화면 문구를 보인다", () => {
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments?*", envelope({ comments: [], hasNext: false })).as("getNone");
    cy.visit("/records/my-comments");
    cy.wait("@getNone", LOAD_TIMEOUT);
    cy.contains("남긴 댓글이 없어요").should("be.visible");
  });
});

describe("퀴즈 결과 댓글 기능 플래그와 설정", () => {
  beforeEach(() => {
    cy.mockApi();
    mockCommentApi();
    cy.fixture("quiz-comment/my-comments.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/users/me/quiz-comments?*", envelope(data)).as("getMyComments");
    });
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments/new-reaction-count", envelope({ count: 3 })).as("getNewCount");
    cy.fixture("records/quiz-history.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/quiz-history", envelope(data)).as("getQuizRecords");
    });
    cy.intercept("GET", "**/api/**/users/me/notification-settings", envelope({
      matching: true, chat: true, marketing: false, commentReply: true,
    })).as("getNotificationSettings");
    cy.intercept("PATCH", "**/api/**/users/me/notification-settings", (req) => {
      req.reply(envelope({ matching: true, chat: true, marketing: false, commentReply: req.body.commentReply }));
    }).as("patchNotificationSettings");
    cy.login();
  });

  it("QC-05 설정 알림에 답글 알림 스위치가 있고 commentReply 로 저장한다", () => {
    cy.visit("/settings");
    cy.wait("@getNotificationSettings", LOAD_TIMEOUT);
    cy.get('[role="switch"][aria-label="답글 알림"]').should("have.attr", "aria-checked", "true").click();
    cy.wait("@patchNotificationSettings").its("request.body").should("deep.equal", { commentReply: false });
  });

  it("서버 플래그가 꺼져 있으면 결과 줄·기록 탭 줄·탭 점·설정 스위치가 없고 댓글 API 를 부르지 않는다", () => {
    cy.mockFeatureFlags({ QUIZ_COMMENT: false });
    cy.intercept("GET", "**/api/v1/quiz-history/41/comment-summaries", cy.spy().as("summariesSpy"));
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments/new-reaction-count", cy.spy().as("newCountSpy"));
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments?*", cy.spy().as("myCommentsSpy"));

    cy.visit("/records");
    cy.wait("@getQuizRecords", LOAD_TIMEOUT);
    cy.contains("지난 퀴즈").should("be.visible");
    cy.get('[data-testid="my-quiz-comments-entry"]').should("not.exist");
    cy.get('[data-testid="records-tab-dot"]').should("not.exist");

    cy.visit("/records/41");
    cy.wait("@getQuizRecord41", LOAD_TIMEOUT);
    cy.contains("질문별 선택").should("be.visible");
    cy.get('[data-testid="quiz-comment-summary"]').should("not.exist");

    cy.visit("/settings");
    cy.wait("@getNotificationSettings", LOAD_TIMEOUT);
    cy.get('[role="switch"][aria-label="대화 알림"]').should("exist");
    cy.get('[role="switch"][aria-label="답글 알림"]').should("not.exist");

    cy.get("@summariesSpy").should("not.have.been.called");
    cy.get("@newCountSpy").should("not.have.been.called");
    cy.get("@myCommentsSpy").should("not.have.been.called");
  });

  it("서버 플래그가 꺼져 있으면 댓글 화면·내 댓글 화면 주소로 와도 홈으로 보낸다", () => {
    cy.mockFeatureFlags({ QUIZ_COMMENT: false });
    cy.intercept("GET", COMMENTS_URL, cy.spy().as("commentsSpy"));

    cy.visit(COMMENTS_PATH);
    cy.location("pathname", LOAD_TIMEOUT).should("match", /^\/home\/?$/);
    cy.visit("/records/my-comments");
    cy.location("pathname", LOAD_TIMEOUT).should("match", /^\/home\/?$/);
    cy.get("@commentsSpy").should("not.have.been.called");
  });

  it("서버 플래그가 꺼져도 테스터 모드면 모든 진입점과 화면이 보인다", () => {
    cy.mockFeatureFlags({ QUIZ_COMMENT: false });
    cy.enableTesterMode();

    cy.visit("/records");
    cy.wait(["@getQuizRecords", "@getMyComments", "@getNewCount"], LOAD_TIMEOUT);
    cy.get('[data-testid="my-quiz-comments-entry"]').should("contain.text", "새 반응 3");
    cy.get('[data-testid="records-tab-dot"]').should("exist");

    cy.visit("/records/41");
    cy.wait(["@getQuizRecord41", "@getSummaries"], LOAD_TIMEOUT);
    cy.get('[data-testid="quiz-comment-summary"]').should("have.length", 12);

    cy.visit("/settings");
    cy.wait("@getNotificationSettings", LOAD_TIMEOUT);
    cy.get('[role="switch"][aria-label="답글 알림"]').should("exist");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", LOAD_TIMEOUT);
    cy.contains("이야기").should("be.visible");

    cy.visit("/records/my-comments");
    cy.wait("@getMyComments", LOAD_TIMEOUT);
    cy.get('[data-testid="my-quiz-comment"]').should("have.length", 4);
  });
});
