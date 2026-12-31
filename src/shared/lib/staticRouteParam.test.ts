import { describe, expect, it } from "vitest";

import { pickRouteParam } from "./staticRouteParam";

describe("pickRouteParam", () => {
  it.each([
    ["/chat/one-on-one/305/", "one-on-one", "305"],
    ["/chat/one-on-one/305", "one-on-one", "305"],
    ["/chat/group/88/rate/", "group", "88"],
    ["/profile/12/", "profile", "12"],
  ])("정적 빌드에서 param 이 placeholder 여도 %s 의 값을 읽는다", (pathname, segment, expected) => {
    expect(pickRouteParam(pathname, segment, "placeholder")).toBe(expected);
  });

  it("주소에 값이 없거나 placeholder 면 param 을 그대로 쓴다", () => {
    expect(pickRouteParam("/chat/", "group", "88")).toBe("88");
    expect(pickRouteParam("/chat/group/placeholder/", "group", "88")).toBe("88");
  });
});
