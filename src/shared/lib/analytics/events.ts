/**
 * 계측 이벤트 사전(辭典).
 *
 * 이름과 파라미터를 여기 한 곳에 모아 유니온 타입으로 묶는다. 호출부는
 * `trackEvent("screen_view", { ... })` 처럼 부르고, 이름을 틀리거나 파라미터를
 * 빠뜨리면 **컴파일에서** 걸린다. 계측 버그는 배포된 뒤 며칠이 지나서야
 * "데이터가 왜 안 들어오지"로 발견되기 때문에, 잡을 수 있는 건 최대한 앞에서 잡는다.
 *
 * 규칙:
 *   - 이름은 snake_case `object_action`. GA4 예약어(`session_start`, `first_visit`,
 *     `page_view` 등)와 겹치지 않게 짓는다.
 *   - 파라미터에 **개인정보를 넣지 않는다** — 이메일·닉네임·전화번호는 GA4 정책
 *     위반이라 적발 시 속성이 삭제된다. 식별이 필요하면 `user_id`(내부 정수 ID)만 쓴다.
 *   - roomId/memberId 같은 고유 식별자를 파라미터로 넣지 않는다. GA4 에서 쓸모가
 *     없고(카디널리티) 준식별자 유출만 된다. 그런 분석은 BigQuery 쪽에서 한다.
 */

/** 댓글 화면에 들어온 자리. 주소의 `from` 쿼리로 넘기고, 없으면 알림·딥링크(link)다. */
export type QuizCommentEntry = "result" | "my_comments" | "link";

/** 알림을 눌렀을 때 간 곳. external 은 어드민 공지가 실은 앱 밖 https 주소다. */
export type NotificationLinkKind = "app" | "external" | "none";

/** 서버가 판정한 현재 기간. 기기 요일로 파생하지 않는다 — `AnalyticsContext` 참고. */
export type AnalyticsPeriod = "QUIZ_PERIOD" | "MATCHING_PERIOD" | "CHATTING_PERIOD";

/**
 * 모든 이벤트에 자동으로 붙는 파라미터.
 *
 * 호출부는 이 값을 넘기지 않는다. `setAnalyticsContext()`가 gtag 전역에 한 번
 * 세팅해 두면 이후 모든 이벤트에 따라붙는다.
 */
export interface AnalyticsContext {
  /**
   * 현재 기간. 기간별로 퍼널을 쪼개 보기 위한 축이다.
   * 아직 못 읽었거나 조회에 실패하면 없다(= '모름'), 값을 지어내지 않는다.
   */
  period?: AnalyticsPeriod;
  /**
   * 주차 코호트 키. `GET /api/v1/system/state`의 year/month/week 를 조립한 값으로
   * `"2026-09-W2"` 형태다. 주 단위로 도는 서비스라 "이번 주 퍼널이 지난주보다
   * 나아졌나"가 기본 질문인데, GA4 의 날짜 축만으로는 주차 경계가 맞지 않는다.
   */
  week_key?: string;
}

/** 소셜 로그인 제공자. */
export type LoginProvider = "kakao" | "apple";

/**
 * 로그인 경로.
 *
 * `native` 는 앱의 SDK 시트, `redirect` 는 BE 를 거치는 웹 리다이렉트다. 같은
 * 제공자라도 성공률이 크게 다를 수 있어(네이티브 설정이 어긋나면 폴백을 탄다)
 * 반드시 나눠 본다.
 */
export type LoginMethod = "native" | "redirect";

/**
 * 가입 단계.
 *
 * ⚠️ 이 단계들은 **전부 URL `/` 하나 안에서** `Tutorial.tsx` 의 `step` 상태로
 * 돌아간다. 즉 화면 추적만으로는 어느 단계에서 이탈했는지 원리적으로 알 수 없고,
 * 아래 이벤트가 유일한 관측 수단이다.
 */
export const SIGNUP_STEP_NAMES = ["login", "profile", "intro_note"] as const;
export type SignupStepName = (typeof SIGNUP_STEP_NAMES)[number];

/** 이벤트별 파라미터. 키가 곧 이벤트 이름이다. */
export interface AnalyticsEventMap {
  /**
   * 화면 진입. GA4 기본 `page_view` 는 **끄고**(send_page_view: false) 이걸 쓴다.
   * `ClientLayout`이 리다이렉트(`router.replace`)를 자주 쏘는데, 자동 수집은 그
   * 리다이렉트마다 유령 조회를 만들어 이탈률을 통째로 부풀린다.
   */
  screen_view: {
    screen_name: string;
    screen_path: string;
  };
  /**
   * 화면 이탈 시 체류 시간.
   *
   * `duration_ms` 는 진입~이탈 벽시계, `engaged_ms` 는 그중 **화면이 실제로 보이던**
   * 시간만 누적한 값이다. 둘을 나눠 두지 않으면 앱을 켜 둔 채 방치한 시간이 전부
   * 체류로 잡혀 지표가 무의미해진다.
   */
  screen_engagement: {
    screen_name: string;
    screen_path: string;
    duration_ms: number;
    engaged_ms: number;
  };

  /** 로그인 버튼을 눌렀다. 이후 성공/취소/실패 중 하나가 따라온다. */
  login_start: { provider: LoginProvider; method: LoginMethod };
  /**
   * 로그인이 끝났다. `is_new_user` 가 true 면 곧바로 가입 퍼널로 이어진다 —
   * "로그인은 되는데 가입에서 빠진다"를 보려면 이 구분이 있어야 한다.
   */
  login_success: { provider: LoginProvider; method: LoginMethod; is_new_user: boolean };
  /** 사용자가 제공자 화면에서 스스로 취소했다. 실패와 구분해야 한다 — 원인이 전혀 다르다. */
  login_cancel: { provider: LoginProvider; method: LoginMethod };
  /** 로그인이 실패했다. `reason` 은 사람이 읽을 짧은 분류값이며 원문 에러가 아니다. */
  login_fail: { provider: LoginProvider; method: LoginMethod; reason: string };

  /** 가입 단계 진입. 퍼널의 분모다. */
  signup_step_view: { step_index: number; step_name: SignupStepName };
  /** 그 단계의 검증을 통과해 다음으로 넘어갔다. 퍼널의 분자다. */
  signup_step_complete: { step_index: number; step_name: SignupStepName };
  /** 가입 완료(회원 생성 성공). 전환 이벤트로 표시할 값이다. */
  signup_complete: Record<string, never>;
  /** 가입 요청이 거절됐다. `reason` 은 짧은 분류값이다 — 입력값은 절대 싣지 않는다. */
  signup_fail: { step_index: number; step_name: SignupStepName; reason: string };
  /** 사용자가 가입을 포기하고 로그인 화면으로 나갔다. 이탈 지점을 직접 가리킨다. */
  signup_abandon: { step_index: number; step_name: SignupStepName };

  /**
   * 홈 카드가 보였다. **클릭률의 분모다.**
   *
   * 이 이벤트 없이 클릭만 세면 "몇 명이 눌렀나"는 알아도 "본 사람 중 몇 %가 눌렀나"는
   * 알 수 없다. 기간마다 뜨는 카드가 다르므로(퀴즈 기간엔 퀴즈 카드, 매칭 기간엔 매칭
   * 카드) `period` 전역 파라미터와 함께 보면 기간별 클릭률이 그대로 나온다.
   */
  card_impression: { card_name: CardName; card_state: string };
  /** 홈 카드의 CTA 를 눌렀다. 클릭률의 분자다. */
  card_click: { card_name: CardName; card_state: string; action: string };

  /** 퀴즈 화면에 들어와 문항을 받았다. 퀴즈 퍼널의 분모다. */
  quiz_start: { quiz_set_id: string; question_count: number; resumed: boolean };
  /** 문항 하나에 답했다. `step_index` 로 몇 번째 문항에서 그만두는지 볼 수 있다. */
  quiz_answer: { step_index: number; question_count: number };
  /** 마지막 문항까지 답했다. 퀴즈 퍼널의 분자다. */
  quiz_complete: { quiz_set_id: string; question_count: number };
  /** "새로 풀기" — 이번 주 답변을 지우고 처음부터. */
  quiz_restart: Record<string, never>;

  /** 매칭 결과 화면에 들어왔다. 매칭 퍼널의 분모다. */
  matching_result_view: { candidate_count: number };
  /** 후보 카드를 눌러 소개 노트를 열었다. `state` 는 그 상대와의 현재 관계다. */
  matching_profile_open: { state: string };
  /** 대화 신청/수락/거절. `ok` 가 false 면 서버가 거절한 것이다. */
  match_request_send: { ok: boolean };
  match_request_accept: { ok: boolean };
  match_request_reject: { ok: boolean };
  /**
   * 그룹 매칭 거절. 참여는 FE 이벤트가 없다 — 거절하지 않으면 금 00:00에 서버가 참여로 처리한다(#397).
   * 예전 `group_match_join`(수락 버튼)은 버튼이 사라지며 함께 뺐다.
   */
  group_match_decline: Record<string, never>;

  /**
   * API 가 실패했다.
   *
   * "이 화면에서 왜 이탈하는가"의 답이 대개 여기 있다. 체류 시간과 퍼널만 보면
   * "사용자가 흥미를 잃었다"로 읽히는 이탈이, 실은 버튼을 눌렀는데 500 이 떨어진
   * 것이었던 경우가 많다.
   */
  api_error: { endpoint: string; status: number; code: string };

  /**
   * 토큰 refresh 결과. 성공·서버 거부·서버에 닿지 못함을 나눠 센다.
   *
   * `unreachable` 은 예전에 로그아웃으로 처리하던 경우다(네트워크 오류·취소·타임아웃·세션과 무관한 서버 오류).
   * 이 비율로 "푸시 탭 후 로그아웃" 수정의 효과를 본다. `code` 는 서버가 답한 에러 코드다. 없으면 빈 문자열.
   */
  auth_refresh: { result: "ok" | "rejected" | "unreachable"; code: string };
  /**
   * 앱 호스트에 refresh 쿠키가 없어 `api.ditto.pics`(옛 쿠키)로 다시 보냈다(서버 ADR 0067).
   * 2026-12-24 배포 뒤 몇 주 지나 0에 가까워지면 이 재시도를 지운다.
   */
  auth_refresh_legacy_cookie: { result: "ok" | "rejected" | "unreachable" };

  /** 메시지를 보냈다. 대화가 실제로 일어났는지 보는 핵심 참여 지표다. */
  /** `QUIZ_CARD` 는 8.1 질문 카드(IMP-1 성공 지표 "카드 전송 수"). */
  chat_message_send: { room_type: ChatRoomType; message_type: "TEXT" | "IMAGE" | "QUIZ_CARD" };

  /** 그룹 투표. 만남 성사로 이어지는 마지막 단계라 따로 본다. */
  vote_create: { option_count: number };
  vote_submit: Record<string, never>;
  /** 진행 중 투표에 선택지를 덧붙인 경우. 생성 시 선택지와 구분해서 센다. */
  vote_option_add: { option_type: "place" | "time" };
  vote_close: Record<string, never>;

  /** 대화 상대 평가 제출. `end_type` 은 1월 실험 문항으로 낸 1:1 평가에만 있다. */
  rating_submit: { room_type: ChatRoomType; end_type?: RatingEndType };

  /*
   * 평가 뒤 시크릿 매칭 안내(1월 실험 A-2). 평가 번호는 싣지 않는다(위 규칙) — 평가는 한 번만 낼 수 있어
   * 한 평가에 한 번씩만 나가고, 사람·주차는 전역 `user_id`·`week_key` 로 잇는다. 신청·수락은 서버 DB 로 센다.
   */
  /** 안내 대상으로 판정했다. 이 중 `secret_toast_shown` 이 없으면 대상인데 못 본 것이다. */
  secret_toast_eligible: { secret_state: string; end_type: RatingEndType };
  /** 안내 토스트가 실제로 떴다. 다른 토스트에 막혀 안 뜨면 나가지 않는다. */
  secret_toast_shown: { secret_state: string; end_type: RatingEndType };
  /**
   * 결과 화면에 시크릿 후보가 한 명 이상 보였다(진입마다 한 번). 안내를 본 사람만이 아니라 모두 센다 —
   * 안내를 켜기 전 주와 비교할 값이 필요하다.
   */
  secret_candidates_viewed: { candidate_count: number; tab: "request" | "accept" };

  /**
   * OS 알림 권한 요청의 결과.
   *
   * 거절률이 높으면 재방문이 통째로 막힌다 — 이 서비스는 주 단위로 도는 이벤트를
   * 푸시로 알리기 때문에, 권한이 없으면 사용자가 돌아올 계기 자체가 사라진다.
   */
  push_permission_result: { granted: boolean };
  /**
   * 퀴즈 완료 화면의 알림 안내. OS 알림을 거절한 사람에게 매주 다시 묻는 자리다(시스템 창은 OS 가 다시
   * 안 띄우므로 거절 상태면 설정 앱으로 보낸다). `action` 은 그 안내가 하려는 일이다.
   * 노출 → 클릭 → 결과 순으로 보면 "다시 물어서 몇 명이 켰나"가 나온다.
   */
  notify_prompt_view: { action: NotifyPromptAction };
  notify_prompt_click: { action: NotifyPromptAction };
  /** `outcome` 은 `requestPushPermission` 결과이거나, 서버 설정만 켠 경우 `enabled` 다. */
  notify_prompt_result: { action: NotifyPromptAction; outcome: string };
  /** 알림을 눌러 앱으로 들어왔다. 앱 화면으로 보냈는지, 외부 주소(공지)를 열었는지 구분한다. */
  notification_open: { has_deep_link: boolean; link_kind: NotificationLinkKind };

  /**
   * 이용 가이드 시트를 열었다. 홈 타임라인 제목 옆 ? 아이콘에서 연다.
   * 노출 이벤트가 없으므로 분모는 홈 `screen_view` 로 본다.
   */
  guide_open: { entry: GuideEntry };
  /** 가이드 시트에서 [자세한 가이드 보기]를 눌러 노션 가이드로 나갔다. `guide_open` 이 분모다. */
  guide_detail_open: { entry: GuideEntry };

  /** 홈 이벤트 팝업이 떴다(세션당 한 번). `event_id` 는 `features/event/model/events.ts` 의 id 다. */
  event_popup_view: { event_id: string };
  /** 이벤트 팝업에서 누른 버튼. `event_popup_view` 가 분모다. */
  event_popup_click: { event_id: string; action: EventPopupAction };

  /*
   * 비회원 웹 퀴즈(/play, IMP-3). 한 경로 안에서 시작·문항·결과·다운로드 화면이 바뀌어 화면 이름만으로는
   * 퍼널을 볼 수 없다. 개별 답·확률은 싣지 않는다(서버에도 보내지 않는 값이다).
   */
  /** 다운로드 안내의 [디토 질문, 먼저 풀어보기] 카드. 브라우저 웹 게이트가 덮은 화면이라 경로마다 screen_name 이 다르다. */
  web_quiz_entry_click: Record<string, never>;
  /** [시작하기]. 다시 풀기 뒤의 시작도 센다. 분모는 `web_quiz` `screen_view` 다. */
  web_quiz_start: { question_count: number };
  /** 마지막 문항을 골라 결과 화면에 들어왔다. 답을 고쳐 다시 들어오면 또 센다. */
  web_quiz_complete: { question_count: number };
  /** 결과 화면에서 누른 것. `web_quiz_complete` 가 분모다. */
  web_quiz_result_click: { action: WebQuizResultAction };
  /** 공유 채널을 눌렀다. 실제로 보냈는지는 알 수 없어 연 것(opened)·복사한 것(copied)·실패만 남긴다. */
  web_quiz_share: { channel: WebQuizShareChannel; outcome: WebQuizShareOutcome };
  /** [네] 뒤 다운로드 화면의 스토어 버튼. */
  web_quiz_store_click: { store: StoreName };

  /*
   * 퀴즈 결과 댓글(IMP-4, 기획 FE-7). 결과 화면·내 댓글 화면 진입은 screen_view 로 본다.
   * 댓글 내용·닉네임은 싣지 않는다.
   */
  /** 댓글 화면에 들어왔다. `entry` 가 link 면 알림·딥링크로 왔다. */
  quiz_comment_open: { entry: QuizCommentEntry };
  /** 댓글이나 답글을 남겼다. 서버가 받은 것만 센다. */
  quiz_comment_write: { is_reply: boolean };
  /** 공감을 눌렀거나(on true) 취소했다. */
  quiz_comment_react: { reaction: string; on: boolean };
  /** 댓글 작성자 프로필 시트를 열었다. */
  quiz_comment_profile_open: Record<string, never>;
  /** 공감 칩을 길게 눌러 누른 사람 말풍선을 열었다. */
  quiz_comment_reactors_open: { reaction: string };
  /** 내 댓글 화면에서 칸을 눌러 대화로 갔다. `has_new` 는 그 칸에 새 반응이 있었는지다. */
  quiz_comment_my_select: { has_new: boolean };

  /** 탈퇴 사유 선택 화면까지 갔다. 실제 탈퇴보다 훨씬 많아야 정상이다. */
  withdraw_start: Record<string, never>;
  /** 탈퇴 완료. `reason` 은 정해진 선택지 값이며, 자유 입력(reasonDetail)은 싣지 않는다. */
  withdraw_complete: { reason: string };
}

/**
 * 퀴즈 완료 화면 알림 안내가 하려는 일.
 * `enable` 서버 매칭 알림만 켠다 · `request` 시스템 권한 창 · `settings` 설정 앱 열기 · `guide` 옛 앱 문구 안내.
 */
export type NotifyPromptAction = "enable" | "request" | "settings" | "guide";

/** 채팅방 종류. 1:1 과 그룹은 참여 양상이 전혀 달라 반드시 나눠 본다. */
export type ChatRoomType = "one_on_one" | "group";

/** 평가한 1:1 방이 끝난 방식(평가한 사람 기준). 서버 `endType` 그대로다. */
export type RatingEndType = "EXPIRED" | "SELF_LEFT" | "PARTNER_LEFT" | "UNKNOWN";

/** 이용 가이드를 연 자리. 지금은 홈 타임라인 하나다. */
export type GuideEntry = "home_timeline";

/**
 * 이벤트 팝업 버튼. `participate` 참여 링크 열기 · `never_show` 다시 보지 않기 · `close` 닫기(앱을 다시 켜면 또 뜸).
 * `hide_day`(하루 동안 보지 않기)는 2026-12-22 새벽 첫 배포에만 있었다.
 */
export type EventPopupAction = "participate" | "never_show" | "close";

/** 홈에서 기간마다 하나씩 뜨는 카드. */
export type CardName = "quiz" | "matching";

/** 웹 퀴즈 결과 화면 버튼. `yes` = [네](다운로드 화면으로). */
export type WebQuizResultAction = "yes" | "share" | "breakdown" | "restart";
export type WebQuizShareChannel = "link" | "kakao" | "instagram" | "x";
export type WebQuizShareOutcome = "opened" | "copied" | "failed";
export type StoreName = "app_store" | "google_play";

export type AnalyticsEventName = keyof AnalyticsEventMap;
