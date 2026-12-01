import { describe, expect, it } from "vitest";

import { pickOlderCursor } from "@/features/chat/hooks/useOlderMessages";

describe("pickOlderCursor", () => {
  it("더 오래된 쪽(작은 id)으로만 움직인다", () => {
    expect(pickOlderCursor(26, 5)).toBe(5);
    // 원문 건너뛰기가 먼저 5 까지 내려간 뒤 늦게 끝난 조회가 20 을 줘도 되돌리지 않는다.
    expect(pickOlderCursor(5, 20)).toBe(5);
  });

  it("어느 쪽이든 더 없음(null)이면 더 없음이다", () => {
    expect(pickOlderCursor(26, null)).toBeNull();
    expect(pickOlderCursor(null, 10)).toBeNull();
  });
});
