import { describe, expect, it } from "vitest";

import { hasMovedBeyondSlop } from "@/shared/lib/gestureSlop";

describe("hasMovedBeyondSlop", () => {
  it("움직인 직선 거리로 잰다", () => {
    expect(hasMovedBeyondSlop(8, 6)).toBe(false);
    expect(hasMovedBeyondSlop(9, 6)).toBe(true);
  });
});
