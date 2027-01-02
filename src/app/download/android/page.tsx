"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * 옛 Android 출시 알림 신청 주소. 출시가 끝나 화면은 없앴고, 저장해 둔 주소로 들어온 사람을 다운로드 안내로 보낸다.
 * 이 파일까지 지우면 없는 주소가 되어 CloudFront 폴백이 깨진 옛 첫 화면을 내려준다.
 */
export default function LegacyAndroidDownloadPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/download");
  }, [router]);

  return null;
}
