/**
 * 퀴즈 결과 댓글(IMP-4, ditto-server #432). 결과 화면 한 줄(QC-01), 댓글 화면(QC-02), ⋯ 메뉴(QC-03),
 * 작성자 프로필(QC-04), 답글 알림 스위치(QC-05), 기록 탭 줄·탭 점(QC-06), 내 댓글 화면(QC-07).
 * 기록 상세는 records-tab.cy.ts 와 같은 마감된 퀴즈셋 41 을 쓴다.
 */

type Envelope = { success: boolean; data: unknown; error?: { code: string; message: string; statusCode: number } };

const COMMENTS_PATH = "/records/comments/?quizSetId=41&quizId=4203";

function envelope(data: unknown): Envelope {
  return { success: true, data };
}

function failure(code: string, message: string, statusCode: number): Envelope {
  return { success: false, data: null, error: { code, message, statusCode } };
}

function mockCommentApi() {
  cy.fixture("records/quiz-history-closed.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-history/41", envelope(data)).as("getQuizRecord41");
  });
  cy.fixture("quiz-comment/summaries-41.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-history/41/comment-summaries", envelope(data)).as("getSummaries");
  });
  cy.fixture("quiz-comment/comments-4203.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-history/41/quizzes/4203/comments*", envelope(data)).as("getComments");
  });
  cy.fixture("quiz-comment/author-profile-501.json").then((data: unknown) => {
    cy.intercept("GET", "**/api/v1/quiz-comments/*/author-profile", envelope(data)).as("getAuthorProfile");
  });
  cy.intercept("PUT", "**/api/v1/quiz-comments/*/seen", envelope(null)).as("markSeen");
}

describe("퀴즈 결과 댓글", () => {
  beforeEach(() => {
    cy.mockApi();
    mockCommentApi();
    cy.login();
  });

  it("결과 화면 문항 아래에 공감·댓글 수 한 줄을 그리고 댓글 화면으로 간다 (QC-01)", () => {
    cy.visit("/records/41");
    cy.wait(["@getQuizRecord41", "@getSummaries"], { timeout: 15000 });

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

  it("댓글 화면에 질문·비율, 댓글·답글, 고른 답, 지워진 자리를 그린다 (QC-02)", () => {
    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.contains("이야기").should("be.visible");
    cy.get('[data-testid="quiz-comment-question"]').within(() => {
      cy.contains("시간이 멈춘다면 그 시각은?");
      cy.get('[aria-current="true"]').should("contain.text", "새벽 2시");
    });
    cy.contains("댓글 7").should("be.visible");

    cy.get('[data-testid="quiz-comment"]').should("have.length", 4);
    cy.get('[data-testid="quiz-comment"]').eq(1).within(() => {
      cy.contains("새벽산책");
      cy.contains("아무도 나를 찾지 않는 시간이라 좋아요");
      cy.get('[aria-label="나도요 7"]').should("be.visible");
      cy.get('[data-testid="quiz-comment-reply"]').should("have.length", 2);
      cy.get('[data-testid="quiz-comment-reply"]').eq(0).should("contain.text", "오후 3시");
    });
    cy.get('[data-testid="quiz-comment"]').eq(3).should("contain.text", "삭제된 댓글이에요");
    cy.contains("닉네임과 프로필, 내 답이 함께 보여요").should("be.visible");
  });

  it("공감을 고르면 켜고, 칩을 다시 누르면 끈다", () => {
    cy.intercept("PUT", "**/api/v1/quiz-comments/104/reactions/CURIOUS", envelope([
      { type: "FUNNY", emoji: "😂", label: "웃겨요", count: 9, reactedByMe: false },
      { type: "CURIOUS", emoji: "👀", label: "궁금해요", count: 1, reactedByMe: true },
    ])).as("react");
    cy.intercept("DELETE", "**/api/v1/quiz-comments/104/reactions/CURIOUS", envelope([
      { type: "FUNNY", emoji: "😂", label: "웃겨요", count: 9, reactedByMe: false },
    ])).as("unreact");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[data-testid="quiz-comment"]').eq(2).within(() => {
      cy.get('[aria-label="공감 남기기"]').click();
      cy.get('[data-testid="quiz-comment-reaction-picker"]').contains("궁금해요").click();
    });
    cy.wait("@react");
    cy.get('[data-testid="quiz-comment"]').eq(2).find('[aria-label="궁금해요 1"]').should("have.attr", "aria-pressed", "true").click();
    cy.wait("@unreact");
    cy.get('[data-testid="quiz-comment"]').eq(2).find('[aria-label="궁금해요 1"]').should("not.exist");
  });

  it("댓글을 남기면 요청 키를 실어 보내고 맨 위에 붙인다", () => {
    let body: { content?: string; requestId?: string; parentCommentId?: number } = {};
    cy.intercept("POST", "**/api/v1/quiz-history/41/quizzes/4203/comments", (req) => {
      body = req.body;
      req.reply(envelope({
        commentId: 200, parentCommentId: null, status: "NORMAL", content: req.body.content,
        author: { memberId: 1, nickname: "나", profileImageUrl: null },
        authorChoice: { choiceId: 42032, content: "새벽 2시" }, isMine: true,
        createdAt: "2026-10-29 12:00:00", reactions: [], replies: [],
      }));
    }).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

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
    cy.contains("댓글 8").should("be.visible");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "");
  });

  it("답글 달기는 그 댓글에 답글로 보내고, 취소하면 첫 댓글로 돌아간다", () => {
    let body: { parentCommentId?: number } = {};
    cy.intercept("POST", "**/api/v1/quiz-history/41/quizzes/4203/comments", (req) => {
      body = req.body;
      req.reply(envelope({
        commentId: 201, parentCommentId: 104, status: "NORMAL", content: req.body.content,
        author: { memberId: 1, nickname: "나", profileImageUrl: null },
        authorChoice: { choiceId: 42032, content: "새벽 2시" }, isMine: true,
        createdAt: "2026-10-29 12:00:00", reactions: [], replies: [],
      }));
    }).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[data-testid="quiz-comment"]').eq(1).contains("button", "답글 달기").click();
    cy.contains("새벽산책님에게 답글").should("be.visible");
    cy.contains("button", "취소").click();
    cy.contains("새벽산책님에게 답글").should("not.exist");

    cy.get('[data-testid="quiz-comment"]').eq(2).contains("button", "답글 달기").click();
    cy.get('[aria-label="답글 입력"]').should("have.attr", "placeholder", "답글을 남겨보세요").type("저도요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    cy.then(() => expect(body.parentCommentId).to.equal(104));
    cy.get('[data-testid="quiz-comment"]').eq(2).find('[data-testid="quiz-comment-reply"]').should("contain.text", "저도요");
  });

  it("연락처·링크·금칙어는 보내지 않고 입력을 둔 채 경고한다", () => {
    cy.intercept("POST", "**/api/v1/quiz-history/41/quizzes/4203/comments", cy.spy().as("writeSpy"));

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[aria-label="댓글 입력"]').type("제 번호는 010-1234-5678이에요");
    cy.contains("button", "남기기").click();
    cy.contains("연락처나 링크, 부적절한 표현은 남길 수 없어요").should("be.visible");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "제 번호는 010-1234-5678이에요");
    cy.get("@writeSpy").should("not.have.been.called");

    cy.get('[aria-label="댓글 입력"]').type(" ");
    cy.contains("닉네임과 프로필, 내 답이 함께 보여요").should("be.visible");
  });

  it("너무 자주 쓰면 입력을 둔 채 '조금 뒤에 다시 남겨주세요'를 띄운다", () => {
    cy.intercept("POST", "**/api/v1/quiz-history/41/quizzes/4203/comments", failure("8405", "조금 뒤에 다시 남겨주세요.", 429)).as("write");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[aria-label="댓글 입력"]').type("또 남겨요");
    cy.contains("button", "남기기").click();
    cy.wait("@write");
    cy.contains("조금 뒤에 다시 남겨주세요").should("be.visible");
    cy.get('[aria-label="댓글 입력"]').should("have.value", "또 남겨요");
  });

  it("남의 댓글 ⋯ 메뉴에서 신고하면 댓글 신고로 보내고 마치면 댓글 화면으로 돌아온다 (QC-03)", () => {
    let report: Record<string, unknown> = {};
    cy.intercept("POST", /\/user-reports$/, (req) => {
      report = req.body;
      req.reply(envelope({ id: 77 }));
    }).as("createReport");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[data-testid="quiz-comment"]').eq(1).find('[aria-label="댓글 메뉴"]').first().click();
    cy.get('[data-testid="quiz-comment-menu"]').within(() => {
      cy.contains("새벽산책님의 댓글");
      cy.contains("24시간 안에 확인하고 조치해요");
      cy.contains("서로 댓글이 보이지 않고 매칭도 되지 않아요");
      cy.contains("button", "신고하기").click();
    });

    cy.location("pathname").should("match", /^\/report\/?$/);
    cy.location("search").should("contain", "source=quiz-comment").and("contain", "quizCommentId=101");
    cy.wait("@getAuthorProfile");
    cy.contains("새벽산책").should("be.visible");
    cy.contains("부적절한 행동").click();
    cy.contains("button", "신고하기").click();
    cy.wait("@createReport");
    cy.then(() => {
      expect(report.source).to.equal("quiz-comment");
      expect(report.quizCommentId).to.equal(101);
      expect(report.reportedMemberId).to.equal(501);
    });

    cy.contains("button", "확인").click();
    cy.location("pathname").should("match", /^\/records\/comments\/?$/);
  });

  it("차단하기는 확인을 받고 차단한 뒤 목록을 새로 받는다", () => {
    let blocked: unknown = null;
    cy.intercept("POST", "**/api/v1/users/me/blocks", (req) => {
      blocked = req.body;
      req.reply(envelope(null));
    }).as("block");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[data-testid="quiz-comment"]').eq(2).find('[aria-label="댓글 메뉴"]').click();
    cy.contains("button", "차단하기").click();
    cy.contains("커피홀릭님을 차단할까요?").should("be.visible");
    // ⋯ 메뉴는 닫혔고 확인 창의 버튼만 남는다.
    cy.contains("button", "차단하기").click();
    cy.wait("@block");
    cy.then(() => expect(blocked).to.deep.equal({ memberId: 502 }));
    cy.contains("커피홀릭님을 차단했어요").should("be.visible");
    cy.wait("@getComments");
  });

  it("내 댓글 ⋯ 메뉴에서 지우면 '댓글을 지웠어요'를 띄우고 목록에서 뺀다", () => {
    cy.intercept("DELETE", "**/api/v1/quiz-comments/105", envelope(null)).as("delete");

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

    cy.get('[data-testid="quiz-comment"]').first().find('[aria-label="댓글 메뉴"]').click();
    cy.get('[data-testid="quiz-comment-menu"]').within(() => {
      cy.contains("신고하기").should("not.exist");
      cy.contains("button", "지우기").click();
    });
    cy.wait("@delete");
    cy.contains("댓글을 지웠어요").should("be.visible");
    cy.contains("잠이 안 와서 늘 그 시간에 깨어 있어요").should("not.exist");
    cy.contains("댓글 6").should("be.visible");
  });

  it("아바타를 누르면 작성자 프로필 시트를 띄운다 (QC-04)", () => {
    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });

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
  });

  it("알림으로 열면 그 대화를 본 것으로 남기고, 없는 댓글이면 '삭제된 댓글이에요'를 알린다", () => {
    cy.visit(`${COMMENTS_PATH}&commentId=101`);
    cy.wait("@getComments", { timeout: 15000 });
    cy.wait("@markSeen").its("request.url").should("contain", "/quiz-comments/101/seen");

    // 목록에 '삭제된 댓글이에요' 자리가 없게 빈 목록으로 받아 토스트만 본다.
    cy.fixture("quiz-comment/comments-empty.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/quiz-history/41/quizzes/4203/comments*", envelope(data)).as("getEmpty");
    });
    cy.visit(`${COMMENTS_PATH}&commentId=999`);
    cy.wait("@getEmpty", { timeout: 15000 });
    cy.contains("삭제된 댓글이에요").should("be.visible");
  });

  it("댓글이 없으면 빈 화면 문구를 보인다", () => {
    cy.fixture("quiz-comment/comments-empty.json").then((data: unknown) => {
      cy.intercept("GET", "**/api/v1/quiz-history/41/quizzes/4203/comments*", envelope(data)).as("getEmpty");
    });
    cy.visit(COMMENTS_PATH);
    cy.wait("@getEmpty", { timeout: 15000 });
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

  it("기록 탭에 줄과 탭 점을 보이고 내 댓글 화면으로 간다 (QC-06)", () => {
    cy.visit("/records");
    cy.wait(["@getQuizRecords", "@getMyComments", "@getNewCount"], { timeout: 15000 });

    cy.get('[data-testid="records-tab-dot"]').should("exist");
    cy.get('[data-testid="my-quiz-comments-entry"]').should("contain.text", "내가 남긴 댓글").and("contain.text", "새 반응 3").click();
    cy.location("pathname").should("match", /^\/records\/my-comments\/?$/);
  });

  it("칸마다 주·질문, 내 답, 새 반응, 답글 맥락을 보이고, 누르면 그 대화를 연다 (QC-07)", () => {
    cy.visit("/records/my-comments");
    cy.wait("@getMyComments", { timeout: 15000 });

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

    cy.get('[data-testid="my-quiz-comment"]').eq(0).click();
    cy.location("search").should("contain", "commentId=105").and("contain", "from=my_comments");
    // 내 댓글 화면을 떠날 때 모두 본 것으로 남긴다.
    cy.wait("@markAllSeen");
  });

  it("남긴 댓글이 없으면 빈 화면 문구를 보인다", () => {
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments?*", envelope({ comments: [], hasNext: false })).as("getNone");
    cy.visit("/records/my-comments");
    cy.wait("@getNone", { timeout: 15000 });
    cy.contains("남긴 댓글이 없어요").should("be.visible");
  });
});

describe("퀴즈 결과 댓글 — 기능 플래그와 설정", () => {
  beforeEach(() => {
    cy.mockApi();
    mockCommentApi();
    cy.intercept("GET", "**/api/v1/users/me/quiz-comments/new-reaction-count", envelope({ count: 3 })).as("getNewCount");
    cy.intercept("GET", "**/api/**/users/me/notification-settings", envelope({
      matching: true, chat: true, marketing: false, commentReply: true,
    })).as("getNotificationSettings");
    cy.intercept("PATCH", "**/api/**/users/me/notification-settings", (req) => {
      req.reply(envelope({ matching: true, chat: true, marketing: false, commentReply: req.body.commentReply }));
    }).as("patchNotificationSettings");
    cy.login();
  });

  it("설정 알림에 답글 알림 스위치가 있고 commentReply 로 저장한다 (QC-05)", () => {
    cy.visit("/settings");
    cy.wait("@getNotificationSettings", { timeout: 15000 });
    cy.get('[role="switch"][aria-label="답글 알림"]').should("have.attr", "aria-checked", "true").click();
    cy.wait("@patchNotificationSettings").its("request.body").should("deep.equal", { commentReply: false });
  });

  it("서버 플래그가 꺼져 있으면 진입점이 없고 주소로 와도 홈으로 보낸다", () => {
    cy.mockFeatureFlags({ QUIZ_COMMENT: false });
    cy.intercept("GET", "**/api/v1/quiz-history/*/quizzes/*/comments*", cy.spy().as("commentsSpy"));

    cy.visit("/records/41");
    cy.wait("@getQuizRecord41", { timeout: 15000 });
    cy.contains("질문별 선택").should("be.visible");
    cy.get('[data-testid="quiz-comment-summary"]').should("not.exist");
    cy.get('[data-testid="records-tab-dot"]').should("not.exist");

    cy.visit("/settings");
    cy.wait("@getNotificationSettings", { timeout: 15000 });
    cy.get('[role="switch"][aria-label="대화 알림"]').should("exist");
    cy.get('[role="switch"][aria-label="답글 알림"]').should("not.exist");

    cy.visit(COMMENTS_PATH);
    cy.location("pathname", { timeout: 15000 }).should("match", /^\/home\/?$/);
    cy.get("@commentsSpy").should("not.have.been.called");
  });

  it("서버 플래그가 꺼져도 테스터 모드면 보인다", () => {
    cy.mockFeatureFlags({ QUIZ_COMMENT: false });
    cy.enableTesterMode();

    cy.visit("/records/41");
    cy.wait(["@getQuizRecord41", "@getSummaries"], { timeout: 15000 });
    cy.get('[data-testid="quiz-comment-summary"]').should("have.length", 12);

    cy.visit(COMMENTS_PATH);
    cy.wait("@getComments", { timeout: 15000 });
    cy.contains("이야기").should("be.visible");
  });
});
