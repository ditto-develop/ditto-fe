import { describe, expect, it } from "vitest";

import {
  SWIPE_MAX_PX,
  SWIPE_THRESHOLD_PX,
  decideSwipeDirection,
  swipeOffset,
  swipeProgress,
} from "@/shared/hooks/useSwipeLeftAction";

describe("decideSwipeDirection", () => {
  it("조금 움직여서는 정하지 않는다(길게 누르기와 같은 기준)", () => {
    expect(decideSwipeDirection(-6, 4)).toBe("undecided");
    expect(decideSwipeDirection(-8, -6)).toBe("undecided");
  });

  it("왼쪽으로 더 많이 움직이면 밀기다", () => {
    expect(decideSwipeDirection(-14, 5)).toBe("left");
  });

  it("세로로 더 많이 움직이면 스크롤에 맡긴다", () => {
    expect(decideSwipeDirection(-12, 20)).toBe("other");
  });

  it("오른쪽 밀기는 쓰지 않는다(iOS 뒤로 가기와 겹친다)", () => {
    expect(decideSwipeDirection(30, 2)).toBe("other");
  });
});

describe("swipeOffset", () => {
  it("문턱까지는 손가락을 그대로 따라간다", () => {
    expect(swipeOffset(-5)).toBe(0);
    expect(swipeOffset(40)).toBe(40);
    expect(swipeOffset(SWIPE_THRESHOLD_PX)).toBe(SWIPE_THRESHOLD_PX);
  });

  it("문턱을 넘으면 절반만 따라오고 상한에서 멈춘다", () => {
    expect(swipeOffset(SWIPE_THRESHOLD_PX + 20)).toBe(SWIPE_THRESHOLD_PX + 10);
    expect(swipeOffset(500)).toBe(SWIPE_MAX_PX);
  });
});

describe("swipeProgress", () => {
  it("문턱에서 1이 되고 넘어도 1이다", () => {
    expect(swipeProgress(0)).toBe(0);
    expect(swipeProgress(SWIPE_THRESHOLD_PX / 2)).toBe(0.5);
    expect(swipeProgress(SWIPE_MAX_PX)).toBe(1);
  });

  it("startAt 전에는 0 이고 거기서부터 문턱까지 채운다", () => {
    expect(swipeProgress(20, 40)).toBe(0);
    expect(swipeProgress(50, 40)).toBe(0.5);
    expect(swipeProgress(SWIPE_THRESHOLD_PX, 40)).toBe(1);
  });
});
