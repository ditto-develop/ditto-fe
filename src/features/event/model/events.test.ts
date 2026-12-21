import { describe, expect, it } from "vitest";
import { findActiveEvent, HOME_EVENTS } from "@/features/event/model/events";

const kst = (iso: string) => Date.parse(`${iso}+09:00`);

describe("findActiveEvent", () => {
  it("연말 이벤트는 12.22 00:00 KST 부터 1.3 23:59:59 KST 까지다", () => {
    expect(findActiveEvent(kst("2026-12-21T23:59:59"))).toBeNull();
    expect(findActiveEvent(kst("2026-12-22T00:00:00"))?.id).toBe("year_end_2026");
    expect(findActiveEvent(kst("2027-01-03T23:59:59"))?.id).toBe("year_end_2026");
    expect(findActiveEvent(kst("2027-01-04T00:00:00"))).toBeNull();
  });

  it("이벤트 id 는 서로 달라야 한다 — 하루 동안 보지 않기 기록이 섞이지 않게", () => {
    const ids = HOME_EVENTS.map((event) => event.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
