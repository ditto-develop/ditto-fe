import type { Metadata } from "next";

import { WebQuizPage } from "@/features/web-quiz/ui/WebQuizPage";

const TITLE = "디토 질문, 먼저 풀어보기";
const DESCRIPTION = "지난주 디토 유저들이 답한 질문 12개. 나와 같은 답을 한 사람, 얼마나 될까요?";
const OG_IMAGE = { url: "/assets/og/web-quiz.png", width: 1200, height: 630, alt: TITLE };

// 공유 링크(?utm_source=share)로 들어와도 미리보기·검색은 이 주소 하나로 모은다.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/play/" },
  openGraph: {
    type: "website",
    siteName: "ditto",
    locale: "ko_KR",
    url: "/play/",
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE.url],
  },
};

export default function PlayPage() {
  return <WebQuizPage />;
}
