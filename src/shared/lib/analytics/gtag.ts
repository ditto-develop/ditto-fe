import type {
  AnalyticsContext,
  AnalyticsEventMap,
  AnalyticsEventName,
} from "@/shared/lib/analytics/events";

/**
 * GA4 어댑터.
 *
 * **이 파일만 GA4 를 안다.** 호출부는 전부 `@/shared/lib/analytics` 의 공개 API 만
 * 쓴다. 나중에 GTM 이나 다른 분석 도구로 갈아탈 때 갈아엎을 파일이 여기 하나로
 * 끝나도록 하기 위해서다.
 *
 * 계측은 **절대 앱을 깨뜨리면 안 된다.** 아래 모든 함수는 스크립트가 없으면
 * 조용히 아무 일도 하지 않는다. 실제로 안 붙는 경우가 흔하다:
 *   - 측정 ID 가 비어 있다(로컬 dev, Cypress)
 *   - 광고 차단기가 gtag.js 요청을 막았다(웹 방문자 일부)
 *   - 아직 `strategy="afterInteractive"` 로드가 끝나지 않았다
 */

/**
 * 측정 ID.
 *
 * ⚠️ `output: 'export'` 라 `process.env.NEXT_PUBLIC_*` 는 **빌드 시점에 문자열로
 * 정적 치환**된다. 즉 배포 워크플로의 Build 스텝에 이 값을 안 넘기면 빌드는 그냥
 * 성공하고 **프로덕션에서만 계측이 조용히 꺼진다**. deploy-prod.yml 의 deploy 잡을
 * 볼 것 — verify 잡에는 일부러 넣지 않는다(E2E 트래픽이 프로덕션 속성에 섞이면 안 된다).
 *
 * 치환은 `process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID` 라는 **정확한 형태**에만
 * 걸린다. 구조 분해로 꺼내면 치환되지 않아 런타임에 undefined 가 된다.
 */
function getMeasurementId(): string {
  return process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";
}

/** 측정 ID 가 있는지. `ClientLayout`이 스크립트를 붙일지 결정할 때도 쓴다. */
function isAnalyticsEnabled(): boolean {
  return getMeasurementId() !== "";
}

/**
 * `next/script` 로 붙일 gtag.js 주소. 계측이 꺼져 있으면 null 이다.
 *
 * 측정 ID 를 ClientLayout 이 직접 읽지 않게 하려고 여기서 만들어 준다 —
 * `process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID` 를 참조하는 곳을 이 파일 하나로 묶어 둔다.
 */
export function getGtagScriptSrc(): string | null {
  if (!isAnalyticsEnabled()) return null;
  return `https://www.googletagmanager.com/gtag/js?id=${getMeasurementId()}`;
}

/** gtag 가 실제로 붙어 있으면 돌려준다. 아니면 undefined — 호출부는 그냥 빠져나간다. */
function getGtag(): Window["gtag"] {
  if (typeof window === "undefined") return undefined;
  return window.gtag;
}

let initialized = false;

/** 초기화 전에 난 이벤트. `flushPendingEvents()` 가 한 번 비우고, 그 뒤로는 null 이다. */
let pendingEvents: Array<() => void> | null = [];

/**
 * 공식 스니펫과 같은 gtag 함수를 만든다.
 *
 * ⚠️ **반드시 `arguments` 를 그대로 넣는다.** gtag.js 는 `arguments` 객체만 명령으로 처리하고
 * 진짜 배열은 조용히 무시한다. 나머지 인자(`...args`)로 바꾸면 타입도 통과하고 큐에도 쌓이는데
 * 전송은 0건이다 — 2026-09-10 부터 2027-01-02 까지 앱 이벤트가 이렇게 전부 빠졌다.
 */
function createGtag(dataLayer: GtagDataLayer): Gtag {
  return function gtag() {
    // eslint-disable-next-line prefer-rest-params
    dataLayer.push(arguments);
  };
}

/**
 * gtag.js 스니펫이 기대하는 큐를 미리 만들어 둔다.
 *
 * 스크립트가 로드되기 **전에** 발생한 이벤트도 이 큐에 쌓였다가 로드 직후 전송된다.
 * 이게 없으면 콜드 스타트 직후의 첫 화면 진입(=가장 중요한 이벤트)이 통째로 유실된다.
 *
 * 측정 ID 가 없어도 **큐 자체는 만든다.** `dataLayer` 는 스크립트가 붙기 전까지는
 * 그냥 메모리 위의 배열이라 어디로도 나가지 않는다. 대신 이렇게 해 두면 Cypress 가
 * 외부 요청 없이 `window.dataLayer` 를 읽어 "가입 퍼널 이벤트가 실제로 나갔는지"를
 * 검증할 수 있다. 계측은 화면에 아무것도 안 보이는 코드라, 회귀를 잡을 방법이
 * 이것뿐이다. 운영 웹에서는 공통 head의 GTM 스크립트가 큐와 `js` 명령을 먼저 준비한다.
 */
export function initGtagQueue(): void {
  if (typeof window === "undefined" || initialized) return;
  initialized = true;

  if (!window.gtag) {
    window.dataLayer = window.dataLayer ?? [];
    window.gtag = createGtag(window.dataLayer);
    if (isAnalyticsEnabled()) {
      /*
       * 아래 config 의 `send_page_view: false` 만으로는 부족하다. 2027-01-02 에 새로 만든 스트림은 그래도
       * 문서를 열 때마다 page_view 를 한 번 보낸다. GA4 조회수는 page_view 와 screen_view 를 합치므로
       * 첫 화면이 두 번 잡힌다. **`js` 보다 앞**에 넣어야 듣는다(뒤에 넣으면 그대로 나간다).
       * 웹은 이 분기를 타지 않아 `layout.tsx` 의 head 스크립트가 같은 일을 한다.
       */
      window.gtag("set", { send_page_view: false });
      window.gtag("js", new Date());
    }
  }

  // 측정 ID 가 없으면 여기까지다 — 큐만 있고 아무 데도 보내지 않는다.
  if (!isAnalyticsEnabled()) return;

  window.gtag("config", getMeasurementId(), {
    /**
     * 자동 페이지뷰를 끈다. `useScreenTracking` 이 수동으로 보낸다.
     * 켜 두면 `ClientLayout` 의 리다이렉트마다 유령 조회가 쌓인다.
     */
    send_page_view: false,
    /**
     * Google 신호 데이터·광고 개인화를 끈다(2026-10-06, App Store 심사 준비).
     *
     * 켜져 있으면 GA 가 우리 이벤트를 Google 계정의 광고 데이터와 결합한다. 애플은 이걸
     * "추적(tracking)"으로 보고, 그러면 ATT 동의 창과 NSUserTrackingUsageDescription 이
     * 필요해지며 영양성분표에도 추적으로 신고해야 한다. 우리는 광고를 하지 않으므로 끄고
     * `PrivacyInfo.xcprivacy` 의 `NSPrivacyTracking = false` 를 사실로 유지한다.
     * GA 속성 관리 화면의 같은 설정과 별개로 코드에서도 막아 둔다(속성 설정은 누가 켤 수 있다).
     */
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
}

/**
 * 이벤트 전송. 스크립트가 없으면 no-op.
 *
 * 자식 화면의 effect 는 `ClientLayout` 의 초기화 effect 보다 먼저 돈다. 그때 난 이벤트를 바로
 * 넣으면 `config` 보다 앞서 쌓여 gtag.js 가 보낼 곳을 몰라 버린다(로그인 단계의
 * `signup_step_view` 가 그랬다). 그래서 초기화가 끝날 때까지 모아 둔다.
 */
export function trackEvent<K extends AnalyticsEventName>(
  name: K,
  params: AnalyticsEventMap[K],
): void {
  if (typeof window === "undefined") return;
  const send = () => getGtag()?.("event", name, params);
  if (pendingEvents) pendingEvents.push(send);
  else send();
}

/**
 * 초기화 전에 모아 둔 이벤트를 내보낸다. `useAnalytics` 가 설정·사용자 값을 넣은 뒤 한 번 부른다.
 *
 * @param discard 모아 둔 것을 버린다. 브라우저에서 다운로드 안내로 덮일 주소는 첫 렌더에만
 *   원래 화면이 잠깐 마운트된다 — 사용자가 보지 못한 화면의 이벤트라 세지 않는다.
 */
export function flushPendingEvents({ discard }: { discard: boolean }): void {
  const events = pendingEvents;
  pendingEvents = null;
  if (!discard) events?.forEach((send) => send());
}

/**
 * 이후 모든 이벤트에 따라붙을 파라미터를 세팅한다(기간·주차).
 *
 * 이벤트마다 넘기지 않는 이유는 빠뜨리기 때문이다 — 한 군데라도 빠지면 그 이벤트만
 * 기간 축에서 사라져 퍼널이 조용히 어긋난다.
 */
export function setAnalyticsContext(context: AnalyticsContext): void {
  getGtag()?.("set", { ...context });
}

/**
 * 로그인 사용자를 식별한다.
 *
 * `memberId` 는 BE 내부 정수 ID 다. **이메일·닉네임·전화번호는 절대 넘기지 않는다** —
 * GA4 정책 위반이고 적발되면 속성이 삭제된다.
 *
 * user_id 는 크로스 디바이스 결합 키다. 이 앱은 원격 URL 로드라 웹과 앱 웹뷰가
 * 같은 번들을 돌리는데, 이 값이 없으면 한 사람이 기기마다 다른 사람으로 잡힌다.
 */
export function setUserId(memberId: number | null): void {
  getGtag()?.("set", { user_id: memberId === null ? null : String(memberId) });
}

/**
 * 사용자 범위 속성. 로그인 여부와 무관하게 세팅한다 —
 * 비로그인 방문자의 웹/앱 구성도 알아야 하기 때문이다.
 */
export function setUserProperties(params: { platform: string; appVersion?: string }): void {
  getGtag()?.("set", "user_properties", {
    platform: params.platform,
    ...(params.appVersion === undefined ? {} : { app_version: params.appVersion }),
  });
}

/** 로그아웃. user_id 를 떼어 다음 세션이 남의 것으로 붙지 않게 한다. */
export function resetIdentity(): void {
  setUserId(null);
}
