"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import { MEMBER_LEFT_EVENT } from "@/shared/lib/api/apiError";
import { clearToken } from "@/shared/lib/api/client";
import { clearTokens } from "@/shared/lib/auth";
import { normalizePathname } from "@/shared/lib/routePath";

/**
 * 탈퇴한 계정(6012)은 어느 화면의 API 에서 막혀도 세션을 지우고 첫 화면으로 보낸다.
 * 다른 기기에서 탈퇴하면 이 기기에는 access 토큰이 남아 화면이 빈 채로 멈춰 있었다.
 */
export function MemberLeftGate() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const handle = () => {
      // 이 기기에서 탈퇴했으면 탈퇴 화면이 완료 안내를 띄운 뒤 직접 정리한다.
      if (pathname?.startsWith("/settings/withdraw")) return;
      console.log("[session] 탈퇴한 계정(6012)이라 세션을 지운다");
      clearTokens();
      clearToken();
      if (pathname && normalizePathname(pathname) === "/") return;
      router.replace("/");
    };

    window.addEventListener(MEMBER_LEFT_EVENT, handle);
    return () => window.removeEventListener(MEMBER_LEFT_EVENT, handle);
  }, [pathname, router]);

  return null;
}
