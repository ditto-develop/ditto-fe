"use client";

import { useEffect, useState } from "react";

/** 목록 끝의 빈 칸이 보이면 다음 페이지를 받는다. 돌려주는 콜백을 그 칸의 ref 로 단다. */
export function useLoadMoreOnScroll(enabled: boolean, loadMore: () => void) {
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled || !sentinel) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((item) => item.isIntersecting)) loadMore();
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [enabled, sentinel, loadMore]);

  return setSentinel;
}
