import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { isAccessTokenValidFor, setTokens } from "@/shared/lib/auth";

const NOW = new Date("2026-12-05T12:00:00Z").getTime();

function jwtExpiringAt(expiryMs: number): string {
  const payload = Buffer.from(JSON.stringify({ sub: "1", exp: expiryMs / 1000 })).toString("base64url");
  return `header.${payload}.signature`;
}

const storage = new Map<string, string>();

beforeAll(() => {
  Object.assign(globalThis, {
    window: {},
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
});

afterAll(() => {
  Reflect.deleteProperty(globalThis, "window");
  Reflect.deleteProperty(globalThis, "localStorage");
});

afterEach(() => {
  storage.clear();
  vi.useRealTimers();
});

describe("isAccessTokenValidFor", () => {
  it("여유 시간 뒤에도 만료 전이면 true", () => {
    vi.useFakeTimers({ now: NOW });
    setTokens(jwtExpiringAt(NOW + 10 * 60_000));

    expect(isAccessTokenValidFor(60_000)).toBe(true);
  });

  it("여유 시간 안에 만료되면 false", () => {
    vi.useFakeTimers({ now: NOW });
    setTokens(jwtExpiringAt(NOW + 30_000));

    expect(isAccessTokenValidFor(60_000)).toBe(false);
  });

  it("이미 만료됐으면 false", () => {
    vi.useFakeTimers({ now: NOW });
    setTokens(jwtExpiringAt(NOW - 1000));

    expect(isAccessTokenValidFor(0)).toBe(false);
  });

  it("토큰이 없거나 만료 시각을 읽을 수 없으면 false", () => {
    expect(isAccessTokenValidFor(0)).toBe(false);

    setTokens("not-a-jwt");
    expect(isAccessTokenValidFor(0)).toBe(false);
  });
});
