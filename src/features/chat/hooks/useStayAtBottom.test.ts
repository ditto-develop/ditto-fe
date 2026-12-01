import { describe, expect, it } from "vitest";

import {
  createPinTracker,
  isPinnedToBottom,
  nextPinnedState,
  scrollListToBottom,
} from "@/features/chat/hooks/useStayAtBottom";

/**
 * 키보드가 닫히면 목록의 clientHeight 만 커지고 scrollTop 은 그대로라 마지막 메시지가
 * 화면 밖으로 밀린다. 다시 붙이려면 "밀려나기 전에 바닥에 있었는지"를 알아야 하는데,
 * 위로 올려 과거를 읽는 중이라면 끌어내리면 안 된다.
 */
describe("isPinnedToBottom", () => {
  it("바닥에 정확히 붙어 있으면 true", () => {
    expect(isPinnedToBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 })).toBe(true);
  });

  it("몇 px 모자라도 붙은 것으로 본다 — 스무스 스크롤이 소수점을 남긴다", () => {
    expect(isPinnedToBottom({ scrollHeight: 1000, scrollTop: 590, clientHeight: 400 })).toBe(true);
  });

  it("위로 올려 과거를 읽는 중이면 false — 읽던 자리를 뺏지 않는다", () => {
    expect(isPinnedToBottom({ scrollHeight: 1000, scrollTop: 100, clientHeight: 400 })).toBe(false);
  });

  it("스크롤이 없는 짧은 목록은 항상 붙은 것으로 본다", () => {
    expect(isPinnedToBottom({ scrollHeight: 300, scrollTop: 0, clientHeight: 300 })).toBe(true);
  });
});

describe("scrollListToBottom", () => {
  it("바깥 문서 대신 전달받은 메시지 목록의 scrollTop만 바닥으로 맞춘다", () => {
    const list = {
      scrollHeight: 1200,
      scrollTop: 300,
      scrollTo: () => {
        throw new Error("일반 이동은 scrollTo를 쓰지 않는다");
      },
    };

    scrollListToBottom(list);

    expect(list.scrollTop).toBe(1200);
  });

  it("부드러운 이동도 메시지 목록 자체에만 요청한다", () => {
    let options: ScrollToOptions | undefined;
    const list = {
      scrollHeight: 1200,
      scrollTop: 300,
      scrollTo: (nextOptions: ScrollToOptions) => {
        options = nextOptions;
      },
    };

    scrollListToBottom(list, "smooth");

    expect(options).toEqual({ top: 1200, behavior: "smooth" });
  });
});

describe("nextPinnedState", () => {
  it("바닥 정렬 직후 아래 안내 카드가 자라 모자라게 재도 붙은 상태를 유지한다", () => {
    // 1450 높이에서 바닥(772)으로 맞춘 뒤 82px 카드가 붙어 1532 가 된 채 이벤트가 온다.
    expect(
      nextPinnedState(true, 0, { scrollHeight: 1532, scrollTop: 772, clientHeight: 678 }),
    ).toBe(true);
  });

  it("붙어 있다가 위로 올리면 떨어진 것으로 본다", () => {
    expect(
      nextPinnedState(true, 854, { scrollHeight: 1532, scrollTop: 700, clientHeight: 678 }),
    ).toBe(false);
  });

  it("떨어져 있던 목록은 아래로 내려도 바닥에 닿기 전까지 떨어진 상태다", () => {
    expect(
      nextPinnedState(false, 100, { scrollHeight: 1532, scrollTop: 500, clientHeight: 678 }),
    ).toBe(false);
  });

  it("떨어져 있어도 바닥에 닿으면 다시 붙는다", () => {
    expect(
      nextPinnedState(false, 500, { scrollHeight: 1532, scrollTop: 854, clientHeight: 678 }),
    ).toBe(true);
  });
});

describe("createPinTracker", () => {
  it("scroll 이벤트 전이라도 다시 재면 프로그램이 위로 옮긴 위치를 떨어진 것으로 본다", () => {
    // 인용을 눌러 원문으로 한 번에 옮긴 직후 사진이 로드되면 stick 이 먼저 돈다.
    const el = { scrollHeight: 1532, scrollTop: 854, clientHeight: 678 };
    const pin = createPinTracker(el);
    el.scrollTop = 200;
    pin.remember();
    expect(pin.isPinned()).toBe(false);
  });

  it("아래 콘텐츠만 자란 것은 다시 재도 붙은 상태다", () => {
    const el = { scrollHeight: 1532, scrollTop: 854, clientHeight: 678 };
    const pin = createPinTracker(el);
    el.scrollHeight = 1800;
    pin.remember();
    expect(pin.isPinned()).toBe(true);
  });
});
