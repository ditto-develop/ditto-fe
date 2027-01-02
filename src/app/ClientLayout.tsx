"use client";

import { Splash } from "@/components/splash/Splash";
import { useHomeReady } from "@/context/HomeReadyContext";
import { WebDownloadContainer } from "@/features/download/containers/WebDownloadContainer";
import { SanctionGate } from "@/features/sanction";
import { MemberLeftGate } from "@/features/auth/ui/MemberLeftGate";
import { SignupIncompleteGate } from "@/features/auth/ui/SignupIncompleteGate";
import { MswProvider } from "@/mocks/MswProvider";
import {
  ACCESS_TOKEN_KEY,
  clearTokens,
  hasValidSession,
  isAccessTokenValidFor,
} from "@/shared/lib/auth";
import { isSessionEnded, refreshSession } from "@/shared/lib/api/externalClient";
import { getExternalSystemState } from "@/shared/lib/api/externalApi";
import { API_ERROR_CODE, describeError, hasApiErrorCode } from "@/shared/lib/api/apiError";
import { getGtagScriptSrc, useAnalytics } from "@/shared/lib/analytics";
import { initChunkReloadGuard } from "@/shared/lib/chunkReload";
import { initFaro } from "@/shared/lib/observability/faro";
// 부수효과 import: 모듈을 읽는 순간 DB 초기화 전의 id 기록을 비운다(staleLocalIds 주석).
import "@/shared/lib/staleLocalIds";
import { isBootSplashPath, normalizePathname } from "@/shared/lib/routePath";
import { clearPushEntryUnless } from "@/shared/lib/navigation";
import { shouldShowWebDownload } from "@/shared/lib/webGate";
import { clearUnreadBadges } from "@/shared/lib/native/appBadge";
import { initAppShell } from "@/shared/lib/native/appShell";
import {
  clearChatRoomNotifications,
  consumeNotificationNavigation,
  initPushNotifications,
  openNotification,
} from "@/shared/lib/native/pushNotifications";
import {
  clearLegacyScheduledNotifications,
  initLocalNotifications,
} from "@/shared/lib/native/localNotifications";
import { usePathname, useRouter } from "next/navigation";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 콜드 스타트 스플래시의 최대 유지 시간.
 *
 * 루트("/") 부팅 판정은 refresh + 계정 상태 확인 두 번의 네트워크에 걸려 있는데,
 * 일반 API fetch 에는 타임아웃이 없다(externalClient.doFetch). 네트워크가 멈추면
 * 스플래시가 영영 걷히지 않으므로 상한을 둔다 — 상한에 걸리면 로그인 버튼 화면이
 * 뜨고, 사용자는 최소한 다시 시도할 수 있다.
 */
const BOOT_SPLASH_MAX_MS = 6000;

/** 홈 진입 검증을 건너뛰려면 access 토큰이 이만큼은 더 살아 있어야 한다. 곧 만료될 토큰이면 미리 refresh 한다. */
const HOME_VERIFY_SKIP_MARGIN_MS = 60_000;

export function ClientLayout({ children }: { children: React.ReactNode }) {
  const [isHydrated, setIsHydrated] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [splashDone, setSplashDone] = useState(false); // 비로그인 3초 타이머용
  const [homeSplashExpired, setHomeSplashExpired] = useState(false);
  const [isVerifyingSession, setIsVerifyingSession] = useState(false);
  /**
   * 로그인 상태로 루트("/")에 들어온 콜드 스타트에서 "홈으로 보낼지 / 여기 그대로 둘지"
   * 판정이 끝났는지.
   *
   * 판정은 refresh → 계정 상태 확인(getExternalSystemState) → replace("/home") 의
   * 비동기 체인이다. 이 값을 보지 않으면 체인 중간중간 Splash 가 걷혀 **로그인 버튼
   * 화면이 잠깐 스쳐 간다**(스플래시 → 로그인 → 홈 깜빡임):
   *   - 하이드레이션 직후 첫 프레임: 아직 아래 리다이렉트 effect 가 돌기 전이라
   *     isVerifyingSession 이 false 다.
   *   - refresh 응답 직후: isVerifyingSession 을 내린 뒤 계정 상태 확인 + 라우팅이
   *     남아 있어 그동안 루트 화면이 그대로 보인다.
   * 그래서 "부팅 판정이 끝날 때까지" 를 따로 들고, 여기 그대로 둘 때만 세운다.
   */
  const [rootAuthResolved, setRootAuthResolved] = useState(false);
  const [bootSplashExpired, setBootSplashExpired] = useState(false);
  /**
   * 첫 진입(콜드 스타트)에서 Splash가 한 번 걷혔는지.
   *
   * 홈 Splash는 `isHomeReady`에 걸려 있는데 MainSection이 **마운트마다** 그 값을
   * false로 되돌린다. 그래서 앱 안에서 홈으로 다시 들어오거나, 홈에서 다른 탭으로
   * 나가는 순간(전환이 커밋되기 전 path가 아직 '/home'인 프레임)에도 Splash가 떠서
   * 화면이 한 번 깜빡였다. 최초 로드가 끝난 뒤에는 홈의 스켈레톤이 그 자리를 받는다.
   */
  const [initialSplashDone, setInitialSplashDone] = useState(false);
  const sessionVerified = useRef(false);
  const sessionVerifyInFlight = useRef(false);
  /**
   * 보호 경로에서 accessToken 없이 refresh 를 시도 중인지(`guardRefreshInFlight`),
   * 그 시도가 서버에 닿지 못해 루트로 보냈는지(`rootRefreshRetryPending`).
   *
   * accessToken 이 비어도 HttpOnly refresh 쿠키는 살아 있을 수 있다(웹뷰 저장소 정리,
   * 푸시 탭 콜드 스타트 등 — BE 위키 Frontend-App-Push-Login-Fix-Request §2). 쿠키는 JS 가
   * 볼 수 없으니 로그인 화면으로 보내기 전에 한 번 물어본다. 닿지 못해 루트로 보냈으면
   * 루트에서 한 번 더 묻는다.
   */
  const guardRefreshInFlight = useRef(false);
  const rootRefreshRetryPending = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const { isHomeReady } = useHomeReady();

  // trailingSlash: true 라 하드 로드면 "/home/", 클라이언트 내비게이션이면 "/home"이 들어온다.
  // 아래 판정은 전부 정규화한 경로 하나만 본다.
  const path = normalizePathname(pathname);

  // 로그인이 필요 없는 공개 경로
  const isAuthCallbackPath = path === "/auth/callback";
  // OAuth 콜백 경로(/oauth/*, /auth/callback)는 KakaoCallback이 로그인 후 라우팅을
  // 직접 결정한다(신규 회원=signupRequired → 회원가입 Tutorial 유지, 기존 회원 → /home).
  // ClientLayout이 "로그인 상태 + 공개 경로 → /home" 규칙으로 이 경로를 덮어쓰면
  // 회원가입 중인 신규 회원이 토큰 세팅 직후 /home으로 튕긴다. 라우팅 권한을 분리한다.
  const isOAuthFlowPath = path === '/oauth' || path.startsWith('/oauth/') || isAuthCallbackPath;
  // 제재 안내: OAuth 콜백으로 넘어온 제재 회원은 토큰이 아예 없으므로 공개 경로여야 한다.
  const isSanctionPath = path === '/sanction' || path.startsWith('/sanction/');
  /**
   * 약관 3종과 고객 지원은 **로그인 없이 열려야 한다.**
   * 카카오 비즈앱 검수·앱스토어 심사(개인정보처리방침·지원 URL)에 이 URL 을 그대로 제출하는데,
   * 보호 경로면 심사자가 링크를 눌렀을 때 로그인 화면으로 튕겨 내용 자체를 볼 수 없다.
   * 네 화면 모두 정적 텍스트라 API 호출이 없어 비로그인으로 열려도 문제가 없다.
   *
   * 웹 다운로드 안내도 같다(/download/android 는 그리로 넘기는 옛 주소) — 로그인하지 않은 브라우저 방문자가 보는 화면이고,
   * 로그인 상태여도 홈으로 되돌리지 않는다.
   */
  const isPublicDocPath =
    path === '/settings/terms' ||
    path === '/settings/privacy' ||
    path === '/settings/location-terms' ||
    path === '/support' ||
    path === '/support/delete-account' ||
    path === '/support/child-safety' ||
    path === '/download' ||
    path === '/download/android';
  // 비회원 웹 퀴즈(IMP-3). 로그인 상태여도 홈으로 되돌리지 않는다.
  const isWebQuizPath = path === "/play";
  const isPublicPath =
    path === "/" ||
    isOAuthFlowPath ||
    isSanctionPath ||
    isPublicDocPath ||
    isWebQuizPath ||
    path === '/localogin';
  // 관리자 경로: ClientLayout 리다이렉트/스플래시 완전 제외
  const isAdminPath = path === '/admin' || path.startsWith('/admin/');
  /**
   * 로그인 상태면 홈으로 넘겨야 하는 경로(=사실상 루트 "/").
   * 리다이렉트 effect 와 Splash 계산이 같은 판정을 봐야 해서 여기서 한 번만 만든다.
   */
  const isHomeRedirectCandidate =
    isPublicPath &&
    !isOAuthFlowPath &&
    !isSanctionPath &&
    !isPublicDocPath &&
    !isWebQuizPath &&
    path !== '/localogin';

  /**
   * 브라우저면 이 화면 대신 앱 다운로드 안내를 그린다(`shouldShowWebDownload`). 앱 웹뷰인지는
   * 브리지로 가리므로 하이드레이션 뒤에만 판정한다. 막힌 동안에는 세션 확인·로그인 리다이렉트를
   * 돌리지 않는다 — 어차피 볼 수 없는 화면을 위해 서버를 부를 이유가 없다.
   */
  const webGated = isHydrated && shouldShowWebDownload(path);

  // 만료된 임시 토큰(refresh 없는 access)을 제거하고 로그인 상태를 동기화한다.
  const syncAuthState = useCallback(() => {
    setIsLoggedIn(hasValidSession());
  }, []);

  useEffect(() => {
    setIsHydrated(true);
    syncAuthState();
  }, [path, syncAuthState]);

  /**
   * 배포로 청크가 갈린 탭을 살리는 가드. 배포 직후 열려 있던 탭이 라우트를 옮길 때
   * 옛 청크를 요청하다 실패하면 문서를 한 번 다시 받는다(`chunkReload` 주석 참고).
   * 인증·경로와 무관하므로 가장 먼저, 한 번만 건다.
   */
  useEffect(() => initChunkReloadGuard(), []);

  /**
   * 프런트엔드 관측(Grafana Faro). 수집 주소가 없거나 운영 빌드가 아니면 no-op 이다.
   * 인증과 무관하게 첫 화면부터 켠다 — 로그인 전 화면에서 난 오류도 봐야 한다.
   */
  useEffect(() => {
    void initFaro();
  }, []);

  // 네이티브 앱 셸(Capacitor) 초기화. 웹 브라우저에서는 전부 no-op이다.
  // Android 하드웨어 뒤로가기 · 상태바 · 딥링크만 담당한다.
  useEffect(() => {
    let dispose: (() => void) | undefined;
    // 이전 버전이 기기에 예약한 주간 알림을 제거한다. 웹에서는 no-op이다.
    void clearLegacyScheduledNotifications();
    initAppShell({ navigate: (target) => router.push(target) })
      .then((cleanup) => {
        dispose = cleanup;
      })
      .catch((err: unknown) => {
        console.error("[native] 앱 셸 초기화 실패:", err);
      });
    return () => dispose?.();
  }, [router]);

  /**
   * 알림 초기화. **로그인 이후에만** 돈다 — 디바이스 토큰 등록 API가 인증을
   * 요구하므로 비로그인 상태에서 부르면 401이다.
   *
   * 알림 발송은 서버 FCM만 담당한다. 먼저 포그라운드 표시용 로컬 배너의 탭 리스너를
   * 연결하고, 그다음 FCM 권한 요청·토큰 등록·수신 리스너를 초기화한다.
   */
  useEffect(() => {
    if (!isLoggedIn) return;

    let disposed = false;
    const cleanups: Array<() => void> = [];
    const navigate = (target: string) => router.push(target);

    // 초기화가 끝나기 전에 effect가 정리되면 늦게 도착한 정리 함수를 즉시 실행한다.
    const track = (dispose: () => void) => {
      if (disposed) dispose();
      else cleanups.push(dispose);
    };

    void (async () => {
      try {
        track(await initLocalNotifications({ onOpen: (data) => openNotification(data, navigate) }));
      } catch (err: unknown) {
        console.error("[native] 포그라운드 알림 표시 초기화 실패:", err);
      }
      try {
        track(await initPushNotifications({ navigate }));
      } catch (err: unknown) {
        console.error("[native] 푸시 초기화 실패:", err);
      }
    })();

    return () => {
      disposed = true;
      cleanups.forEach((dispose) => dispose());
    };
  }, [isLoggedIn, router]);

  // 로그아웃이 아니라 세션 만료·제재로 끝나도 다음 계정에 앞 계정의 미읽음 수가 보이지 않게 한다.
  useEffect(() => {
    if (!isLoggedIn) return;
    return () => void clearUnreadBadges();
  }, [isLoggedIn]);

  // 채팅방에 들어오면 알림 센터에 남은 그 방 알림을 지운다. 웹·채팅방 밖에서는 no-op 이다.
  // 알림으로 들어온 화면을 벗어났으면 그 표시도 지운다(navigation.clearPushEntryUnless).
  useEffect(() => {
    void clearChatRoomNotifications(pathname);
    clearPushEntryUnless(pathname);
  }, [pathname]);

  // 쓰레기 토큰 감시: 주기적 + 탭 간 storage 변경 시 제거·동기화
  useEffect(() => {
    if (!isHydrated) return;
    const interval = setInterval(syncAuthState, 30_000);
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACCESS_TOKEN_KEY) {
        syncAuthState();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      clearInterval(interval);
      window.removeEventListener("storage", onStorage);
    };
  }, [isHydrated, syncAuthState]);

  // /home 진입 시 refresh로 세션 검증
  useEffect(() => {
    if (!isHydrated || path !== "/home" || !isLoggedIn || webGated) return;
    if (sessionVerified.current || sessionVerifyInFlight.current) return;
    /*
     * 문서가 새로 뜰 때마다 여기로 온다. 그때마다 refresh 하면 토큰 회전 응답을 놓칠 기회만
     * 늘어난다. 탈퇴·제재는 홈 API 응답으로 Gate 가 처리한다.
     */
    if (isAccessTokenValidFor(HOME_VERIFY_SKIP_MARGIN_MS)) {
      console.log("[session] access 토큰이 살아 있어 홈 진입 검증 refresh 를 건너뛴다");
      return;
    }

    sessionVerifyInFlight.current = true;
    setIsVerifyingSession(true);
    refreshSession().then((result) => {
      sessionVerifyInFlight.current = false;
      setIsVerifyingSession(false);
      if (result.kind === "ok") {
        sessionVerified.current = true;
        return;
      }
      /*
       * 서버에 닿지 못했으면(unreachable) 세션이 죽었는지 알 수 없다. 기존 토큰으로 홈을
       * 그대로 두고 — 만료됐으면 홈 API 의 401 이 다시 refresh 한다 — 검증 완료로 표시하지
       * 않아 다음 진입에서 다시 확인한다. 제재 거부는 SanctionGate 가 제재 화면으로 보낸다.
       */
      if (isSessionEnded(result)) {
        clearTokens();
        setIsLoggedIn(false);
        // replace 다 — push 면 로그인 화면에서 뒤로가기를 누른 사용자가 방금 세션이
        // 죽은 /home 으로 되돌아가고, 이 effect 가 다시 로그인 화면으로 밀어내며
        // 히스토리만 한 칸씩 쌓인다(=뒤로가기가 먹지 않는다).
        router.replace("/");
      }
    });
  }, [isHydrated, path, isLoggedIn, webGated, router]);

  useEffect(() => {
    if (!isHydrated || path !== "/home" || !isLoggedIn) {
      setHomeSplashExpired(false);
      return;
    }

    const timer = setTimeout(() => setHomeSplashExpired(true), 2500);
    return () => clearTimeout(timer);
  }, [isHydrated, path, isLoggedIn]);

  // 콜드 스타트 스플래시 상한(BOOT_SPLASH_MAX_MS). 하이드레이션 시점에 한 번만 건다.
  useEffect(() => {
    if (!isHydrated) return;
    const timer = setTimeout(() => setBootSplashExpired(true), BOOT_SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, [isHydrated]);

  useEffect(() => {
    if (!isHydrated || isAdminPath || webGated) return;
    // isLoggedIn state는 pathname 변경 시 별도 effect에서 동기화되어 이 렌더에서는
    // 아직 stale일 수 있다(예: 회원가입 중 토큰 세팅 후 보호 경로로 첫 진입).
    // stale 값으로 잘못 리다이렉트하지 않도록 세션을 즉시 재계산해서 사용한다.
    const loggedIn = hasValidSession();
    if (!loggedIn) {
      if (isPublicPath) {
        /*
         * 보호 경로의 refresh 가 서버에 닿지 못해 여기로 왔다면 한 번 더 묻는다.
         * 성공하면 로그인 상태로 바뀌어 아래 루트 검증 → 홈으로 이어진다.
         */
        if (isHomeRedirectCandidate && rootRefreshRetryPending.current) {
          rootRefreshRetryPending.current = false;
          void refreshSession().then((result) => {
            if (result.kind === "ok") setIsLoggedIn(true);
          });
        }
        // 비로그인 + 공개 경로: 3초 후 스플래시 숨김
        const timer = setTimeout(() => setSplashDone(true), 3000);
        return () => clearTimeout(timer);
      }
      /*
       * 비로그인 + 보호 경로: 로그인 화면으로 보내기 전에 refresh 를 한 번 시도한다
       * (`guardRefreshInFlight` 주석). 그동안 화면은 그대로 두는데, 그 화면의 API 가
       * 먼저 401 을 받아도 refresh 는 single-flight 라 요청은 한 번만 나간다.
       *
       * 로그인 화면 리다이렉트는 전부 replace 다 — 히스토리에 남기면 뒤로가기가
       * 되돌아왔다가 다시 밀려나는 루프가 된다.
       */
      if (guardRefreshInFlight.current) return;
      guardRefreshInFlight.current = true;
      void refreshSession().then((result) => {
        guardRefreshInFlight.current = false;
        if (result.kind === "ok") {
          sessionVerified.current = true;
          setIsLoggedIn(true);
          return;
        }
        // 제재 거부는 SanctionGate 가 제재 화면으로 보낸다.
        if (result.kind === "rejected" && !isSessionEnded(result)) return;
        // 기다리는 사이 다른 경로(화면 API 의 재시도 등)로 토큰이 생겼으면 그대로 둔다.
        if (hasValidSession()) {
          setIsLoggedIn(true);
          return;
        }
        if (result.kind === "unreachable") rootRefreshRetryPending.current = true;
        router.replace("/");
      });
      return;
    }
    // 로그인 상태: 루트(/) → refresh 검증 성공 후 홈으로 리다이렉트.
    // OAuth 콜백 경로는 KakaoCallback이 라우팅을 담당하므로 제외하고,
    // /localogin도 제외한다(isHomeRedirectCandidate 참고).
    // 제재 화면은 토큰이 살아 있는 403(6006/6007) 진입도 있으므로 /home으로 되돌리지 않는다.
    // 약관·고객 지원 화면은 로그인 상태에서도 그대로 머물러야 한다 — 설정에서
    // 들어오는 정상 경로라 /home 으로 되돌리면 로그인 사용자는 이 화면을 아예 못 본다.
    if (!isHomeRedirectCandidate) return;

    if (sessionVerified.current) {
      // replace 다 — push 면 /home 에서 뒤로가기를 눌러 루트로 돌아온 순간 이
      // effect 가 /home 을 다시 쌓아, 몇 번을 눌러도 홈에서 벗어나지 못한다.
      router.replace("/home");
      return;
    }

    if (sessionVerifyInFlight.current) return;

    // 지난 알림 이동이 남긴 표시를 버린다. 남아 있으면 홈으로 보내지 못하고 로그인 화면에 멈춘다.
    consumeNotificationNavigation();
    sessionVerifyInFlight.current = true;
    setIsVerifyingSession(true);
    refreshSession().then(async (result) => {
      sessionVerifyInFlight.current = false;
      setIsVerifyingSession(false);
      if (result.kind === "rejected") {
        setRootAuthResolved(true);
        // 제재 거부는 토큰을 둔 채 SanctionGate 가 제재 화면으로 보낸다.
        if (isSessionEnded(result)) {
          clearTokens();
          setIsLoggedIn(false);
        }
        return;
      }
      /*
       * 서버에 닿지 못했으면(unreachable) 토큰을 지우지 않고 기존 토큰으로 홈으로 간다.
       * 예전에는 여기서 지워서, 푸시를 탭해 문서가 바뀌는 사이 refresh 가 끊기면 쿠키가
       * 멀쩡한데도 로그아웃됐다. 검증 완료로 표시하지 않으므로 access 토큰이 만료돼 있으면 홈 진입
       * 검증이 한 번 더 묻고, 살아 있으면 만료 뒤 401 이 refresh 한다.
       */
      const verified = result.kind === "ok";

      /**
       * refresh 성공은 "토큰이 유효하다"만 보장하지, "계정이 실제로 앱을 쓸 수 있다"는
       * 보장하지 않는다 — 세션은 유효해도 회원가입이 완료되지 않은 계정이 있다
       * (2026-09-08 실기기 로그로 확인). 이걸 확인 안 하고 바로 홈으로 보내면 홈이
       * 카드 없이 잠깐 떴다가 회원가입 화면으로 다시 튕기는 깜빡임이 생긴다.
       * 여기서 먼저 확인해서, 회원가입 미완료면 애초에 로그인 버튼 화면에 그대로 둔다 —
       * 버튼을 누르면 정상적인 로그인 플로우가 새로 시작돼 회원가입으로 이어진다.
       */
      try {
        await getExternalSystemState();
      } catch (err: unknown) {
        console.error("[ClientLayout] 루트 진입 시 계정 상태 확인 실패:", describeError(err));
        if (hasApiErrorCode(err, API_ERROR_CODE.SIGNUP_INCOMPLETE)) {
          // 로그인 버튼 화면에 그대로 둔다. sessionVerified는 세우지 않는다 —
          // 다음 진입(또는 회원가입 완료 후)에 다시 확인해야 한다.
          setRootAuthResolved(true);
          return;
        }
        // 탈퇴한 계정이면 MemberLeftGate 가 토큰을 지웠다. 로그인 버튼 화면에 그대로 둔다.
        if (hasApiErrorCode(err, API_ERROR_CODE.MEMBER_LEFT)) {
          setIsLoggedIn(false);
          setRootAuthResolved(true);
          return;
        }
        // 그 외 에러(네트워크 등)는 기존처럼 홈으로 보내 MainSection이 처리하게 둔다.
      }

      if (verified) sessionVerified.current = true;
      /*
       * 푸시를 탭해 앱이 켜졌으면 그 딥링크가 행선지다. 홈으로 덮지 않는다
       * (`consumeNotificationNavigation` 주석). 이동할 때까지는 스플래시가 받는다 — 루트 홀드가
       * `rootAuthResolved` 없이 남으므로 상한(BOOT_SPLASH_MAX_MS) 전에는 로그인 화면이 비치지 않는다.
       */
      if (consumeNotificationNavigation()) return;
      router.replace("/home");
    });
  }, [
    isHydrated,
    isLoggedIn,
    isPublicPath,
    isHomeRedirectCandidate,
    isAdminPath,
    webGated,
    path,
    router,
  ]);

  // showSplash를 state 없이 순수 파생값으로 계산
  const showSplash = (() => {
    if (isAdminPath) return false;                  // 관리자 경로: 스플래시 없음
    if (webGated) return false;                     // 브라우저: 다운로드 안내가 바로 뜬다
    /**
     * 스플래시가 받는 화면은 **루트(브랜드)와 홈(첫 진입) 둘뿐이다**(`isBootSplashPath`).
     * 나머지는 전부 여기서 끊는다:
     *   - OAuth 콜백: KakaoCallback이 자체 로딩 UI를 렌더한다. 토큰 세팅이 Suspense로
     *     지연되면 isLoggedIn이 stale(false)로 남아 Splash가 회원가입 폼을 영구히 덮는다.
     *   - 제재 안내: 자체 로딩 문구를 쓴다.
     *   - 약관·고객 지원: 링크로 바로 들어오는 사람(심사자 등)이 본다. 정적 텍스트라
     *     기다릴 것이 없는데 스플래시가 덮으면 그냥 안 뜨는 화면처럼 보인다.
     *   - 소개노트(`/profile/{id}`)·채팅방 등 나머지: 새로고침이나 배포 직후 이동으로 문서가
     *     새로 뜨면 스플래시가 떴다 사라지는 번쩍임이 된다. 스켈레톤이 받는다.
     */
    if (!isBootSplashPath(path)) return false;
    if (!isHydrated) return true;                   // SSR / hydration 전
    /**
     * refresh 검증 중 — **콜드 스타트에서만** 스플래시가 받는다.
     *
     * `sessionVerified` 는 문서 단위 ref 라, 홈이 아닌 화면을 직접 열어 들어온 문서
     * (딥링크, 새로고침)는 검증을 한 적이 없다.
     * 그 상태에서 하단 탭 "홈"을 누르면 여기서 검증이 시작되면서 스플래시가 통째로
     * 화면을 덮었다 — 앱 안에서 탭을 옮겼을 뿐인데 부팅 화면이 뜨는 셈이라
     * 깜빡임으로 보인다(QA 2026-09-10). 최초 로드가 끝난 뒤에는 홈 스켈레톤이 받는다.
     */
    if (isVerifyingSession && !initialSplashDone) return true;
    /**
     * 로그인 상태로 루트("/")에 들어온 콜드 스타트: **홈이 뜰 때까지** 스플래시를 유지한다.
     *
     * 이 홀드가 없으면 refresh 응답과 계정 상태 확인 사이, 그리고 하이드레이션 직후
     * 첫 프레임에 스플래시가 걷혀 로그인 버튼 화면이 스쳐 간다
     * (스플래시 → 로그인 → 홈). 판정이 끝나 여기 그대로 두기로 했거나
     * (`rootAuthResolved`) 상한에 걸리면 걷힌다. `initialSplashDone` 을 함께 보는 건
     * 이 홀드를 **콜드 스타트 한 번**으로 못 박기 위해서다 — 로그아웃으로 루트에
     * 돌아왔을 때 isLoggedIn 이 아직 동기화되지 않은 한 프레임에 스플래시가 번쩍이면 안 된다.
     */
    if (
      isLoggedIn &&
      isHomeRedirectCandidate &&
      !initialSplashDone &&
      !rootAuthResolved &&
      !bootSplashExpired
    ) {
      return true;
    }
    /**
     * 비로그인: 콜드 스타트 브랜드 스플래시(3초 타이머).
     *
     * `initialSplashDone`을 함께 본다 — 세션 중 로그아웃으로 "/"에 돌아왔을 때도
     * 3초를 다시 물리면, 기다릴 것이 아무것도 없는데 로그아웃이 그만큼 느려
     * 보인다(로그인 상태로 앱을 켠 세션은 타이머가 돈 적이 없어 `splashDone`이
     * 계속 false라 매번 3초 전부 물렸다).
     */
    if (!isLoggedIn) return !splashDone && !initialSplashDone;
    // 홈은 첫 진입에서만 Splash가 받는다. 재진입·탭 전환은 홈 자체 스켈레톤이 받는다.
    if (path === '/home' && !initialSplashDone) return !isHomeReady && !homeSplashExpired;
    return false;                                   // 로그인 + 다른 페이지
  })();

  // Splash가 한 번 걷히면 이 세션에서는 다시 띄우지 않는다.
  useEffect(() => {
    if (!showSplash && !initialSplashDone) setInitialSplashDone(true);
  }, [showSplash, initialSplashDone]);

  /**
   * 계측(GA4). 화면 진입·체류 시간과 기간/주차 컨텍스트를 담당한다.
   *
   * `enabled` 에 `!showSplash` 를 주는 게 핵심이다 — 스플래시가 덮고 있는 동안은
   * 사용자가 그 화면을 본 게 아니다. 특히 로그인 상태의 콜드 스타트는 루트("/")가
   * 최대 6초간 스플래시 아래 마운트돼 있다가 /home 으로 replace 되므로, 그대로 세면
   * 가입 퍼널 입구인 landing 화면의 지표가 통째로 망가진다.
   *
   * 측정 ID 가 없으면(로컬 dev · Cypress · Storybook) 전부 no-op 이다.
   */
  useAnalytics({ enabled: !showSplash, isLoggedIn });

  const gtagScriptSrc = getGtagScriptSrc();

  const kakaoInit = () => {
    if (window.Kakao && !window.Kakao.isInitialized()) {
      window.Kakao.init(process.env.NEXT_PUBLIC_KAKAO_JS_KEY);
    }
  };

  return (
    <>
      <Script
        src="https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js"
        strategy="lazyOnload"
        onLoad={kakaoInit}
      />
      {/* gtag.js. 측정 ID 가 없으면 아예 붙이지 않는다. 로드에 실패해도(광고 차단 등)
          계측 호출은 전부 no-op 이라 앱 동작에는 영향이 없다. */}
      {gtagScriptSrc && <Script src={gtagScriptSrc} strategy="afterInteractive" />}
      {webGated ? (
        // 브라우저: 주소와 상관없이 앱 다운로드 안내만 그린다. 주소는 그대로 둔다 — 앱 링크를
        // 브라우저로 연 사람이 앱을 깔고 나서 같은 링크를 다시 열 수 있게.
        <WebDownloadContainer />
      ) : (
        <>
          <SanctionGate />
          <SignupIncompleteGate />
          <MemberLeftGate />
          {/* children은 항상 마운트 — Splash가 오버레이로 덮음 */}
          <MswProvider>{children}</MswProvider>
          {showSplash && <Splash />}
        </>
      )}
    </>
  );
}
