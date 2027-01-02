import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * gtag 큐 형식과 순서.
 *
 * gtag.js 는 `arguments` 객체만 명령으로 처리한다. 배열을 넣으면 오류 없이 전송만 0건이 되어
 * 앱 이벤트가 넉 달 가까이 통째로 빠졌다(2027-01-02 확인). 화면에는 아무 흔적이 없어 여기서 막는다.
 */

interface FakeWindow {
  dataLayer?: ArrayLike<unknown>[];
  gtag?: (...args: unknown[]) => void;
}

let fakeWindow: FakeWindow;

/** 모듈 안 초기화 상태를 매번 새로 시작한다. */
function loadGtag() {
  return import("@/shared/lib/analytics/gtag");
}

function queue(): unknown[][] {
  return (fakeWindow.dataLayer ?? []).map((entry) => Array.from(entry));
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_GA_MEASUREMENT_ID", "G-TEST");
  fakeWindow = {};
  vi.stubGlobal("window", fakeWindow);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("gtag 큐", () => {
  it("앱처럼 gtag 가 없던 환경에서도 모든 명령을 arguments 객체로 넣는다", async () => {
    const { flushPendingEvents, initGtagQueue, setUserProperties, trackEvent } = await loadGtag();
    initGtagQueue();
    setUserProperties({ platform: "ios" });
    flushPendingEvents({ discard: false });
    trackEvent("signup_complete", {});

    const kinds = (fakeWindow.dataLayer ?? []).map((entry) => Object.prototype.toString.call(entry));
    expect(kinds).toHaveLength(5);
    expect(new Set(kinds)).toEqual(new Set(["[object Arguments]"]));
  });

  it("초기화 전에 난 이벤트를 config 뒤로 보낸다", async () => {
    const { flushPendingEvents, initGtagQueue, trackEvent } = await loadGtag();
    trackEvent("signup_step_view", { step_index: 0, step_name: "login" });
    expect(queue()).toHaveLength(0);

    initGtagQueue();
    flushPendingEvents({ discard: false });

    expect(queue().map(([command, name]) => [command, command === "js" ? null : name])).toEqual([
      // 자동 page_view 는 js 보다 먼저 꺼야 듣는다.
      ["set", { send_page_view: false }],
      ["js", null],
      ["config", "G-TEST"],
      ["event", "signup_step_view"],
    ]);
  });

  it("다운로드 안내로 덮일 화면이 초기화 전에 쏜 이벤트는 버리고, 이후 이벤트는 보낸다", async () => {
    const { flushPendingEvents, initGtagQueue, trackEvent } = await loadGtag();
    trackEvent("signup_step_view", { step_index: 0, step_name: "login" });
    initGtagQueue();
    flushPendingEvents({ discard: true });
    trackEvent("web_quiz_entry_click", {});

    const events = queue().filter(([command]) => command === "event");
    expect(events.map(([, name]) => name)).toEqual(["web_quiz_entry_click"]);
  });

  it("GTM 스크립트가 먼저 만든 gtag 는 바꾸지 않고 js 명령도 다시 넣지 않는다", async () => {
    const headGtag = vi.fn();
    fakeWindow.gtag = headGtag;
    const { initGtagQueue } = await loadGtag();
    initGtagQueue();

    expect(fakeWindow.gtag).toBe(headGtag);
    expect(headGtag.mock.calls.map(([command]) => command)).toEqual(["config"]);
  });
});
