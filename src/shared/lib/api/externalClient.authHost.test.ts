import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getAccessToken: vi.fn(() => ""),
  setTokens: vi.fn(),
  clearTokens: vi.fn(),
}));
const trackEvent = vi.hoisted(() => vi.fn());

vi.mock("@/shared/lib/auth", () => auth);
vi.mock("@/shared/lib/analytics/gtag", () => ({ trackEvent }));

import { externalApiFetch, getAuthApiBase, isAuthPath, refreshSession } from "@/shared/lib/api/externalClient";

const fetchMock = vi.fn();

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "groupCollapsed").mockImplementation(() => {});
  vi.spyOn(console, "groupEnd").mockImplementation(() => {});
});

afterEach(() => {
  fetchMock.mockReset();
  auth.setTokens.mockClear();
  trackEvent.mockClear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * iOS WebKit 이 api.ditto.pics 쿠키를 7일로 잘라 로그인이 풀리던 문제(서버 ADR 0067).
 * 쿠키를 심고 읽는 요청은 앱 화면과 같은 호스트로 가야 한다.
 */
describe("인증 요청 주소", () => {
  it("refresh·로그아웃·소셜 로그인·심사 로그인만 인증 요청이다", () => {
    expect(isAuthPath("/api/v1/users/auth/refresh")).toBe(true);
    expect(isAuthPath("/api/v1/users/auth/logout")).toBe(true);
    expect(isAuthPath("/api/v1/users/social-login/kakao/native")).toBe(true);
    expect(isAuthPath("/api/v1/users/social-login/apple/native")).toBe(true);
    expect(isAuthPath("/api/v1/users/review-login")).toBe(true);
    expect(isAuthPath("/api/v1/users/me")).toBe(false);
    expect(isAuthPath("/api/v1/matches/1on1")).toBe(false);
  });

  it("앱 호스트(ditto.pics)에서 열리면 그 호스트로 보낸다", () => {
    vi.stubGlobal("window", { location: { host: "ditto.pics", origin: "https://ditto.pics" } });
    expect(getAuthApiBase()).toBe("https://ditto.pics");
  });

  it("그 밖(로컬·테스트)에서는 API 주소로 보낸다", () => {
    vi.stubGlobal("window", { location: { host: "localhost:3000", origin: "http://localhost:3000" } });
    vi.stubEnv("NEXT_PUBLIC_API_BASE", "https://api.example.test");
    expect(getAuthApiBase()).toBe("https://api.example.test");
  });

  it("인증 요청은 앱 호스트로, 나머지 API 는 API 주소로 보낸다", async () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_API_BASE", "https://ditto.pics");
    vi.stubEnv("NEXT_PUBLIC_API_BASE", "https://api.ditto.pics");
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ success: true, data: null })));

    await externalApiFetch("/api/v1/users/auth/logout", { method: "POST" });
    await externalApiFetch("/api/v1/matches/1on1");

    expect(fetchMock.mock.calls[0][0]).toBe("https://ditto.pics/api/v1/users/auth/logout");
    expect(fetchMock.mock.calls[1][0]).toBe("https://api.ditto.pics/api/v1/matches/1on1");
  });
});

describe("refresh — 옛 api.ditto.pics 쿠키로 다시 시도", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_API_BASE", "https://ditto.pics");
    vi.stubEnv("NEXT_PUBLIC_API_BASE", "https://api.ditto.pics");
  });

  it("앱 호스트에서 성공하면 그대로 쓴다", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { accessToken: "new" } }));

    await expect(refreshSession()).resolves.toEqual({ kind: "ok", accessToken: "new" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://ditto.pics/api/v1/users/auth/refresh");
  });

  it("앱 호스트에 쿠키가 없으면(0001) api.ditto.pics 로 다시 보내고, 성공하면 앱 호스트로 한 번 더 보내 쿠키를 옮긴다", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ success: false, error: { code: "0001" } }))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { accessToken: "from-legacy" } }))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { accessToken: "moved" } }));

    await expect(refreshSession()).resolves.toEqual({ kind: "ok", accessToken: "moved" });
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "https://ditto.pics/api/v1/users/auth/refresh",
      "https://api.ditto.pics/api/v1/users/auth/refresh",
      "https://ditto.pics/api/v1/users/auth/refresh",
    ]);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ credentials: "include" });
    expect(auth.setTokens).toHaveBeenCalledWith("moved");
    expect(trackEvent).toHaveBeenCalledWith("auth_refresh_legacy_cookie", { result: "ok" });
  });

  it("옮기는 refresh 가 실패해도 옛 쿠키로 받은 토큰을 쓴다", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ success: false, error: { code: "0001" } }))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { accessToken: "from-legacy" } }))
      .mockRejectedValueOnce(new TypeError("network"));

    await expect(refreshSession()).resolves.toEqual({ kind: "ok", accessToken: "from-legacy" });
    expect(auth.setTokens).toHaveBeenCalledWith("from-legacy");
  });

  it("옛 쿠키도 없으면 세션 종료(rejected)다", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ success: false, error: { code: "0001" } })));

    await expect(refreshSession()).resolves.toEqual({ kind: "rejected", code: "0001" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(["2001", "2002"])("쿠키는 있는데 토큰이 거부(%s)되면 다시 시도하지 않는다", async (code) => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, error: { code } }));

    await expect(refreshSession()).resolves.toEqual({ kind: "rejected", code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
