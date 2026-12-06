import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { MEMBER_LEFT_EVENT, notifyMemberLeftIfBlocked } from "@/shared/lib/api/apiError";

beforeAll(() => {
  Object.assign(globalThis, { window: new EventTarget() });
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("notifyMemberLeftIfBlocked", () => {
  it("탈퇴 코드(6012)면 이벤트를 쏜다", () => {
    const listener = vi.fn();
    window.addEventListener(MEMBER_LEFT_EVENT, listener);

    notifyMemberLeftIfBlocked("6012");

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(MEMBER_LEFT_EVENT, listener);
  });

  it("다른 코드면 쏘지 않는다", () => {
    const listener = vi.fn();
    window.addEventListener(MEMBER_LEFT_EVENT, listener);

    notifyMemberLeftIfBlocked("6006");
    notifyMemberLeftIfBlocked("9999");

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(MEMBER_LEFT_EVENT, listener);
  });
});
