import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { HomeReadyProvider } from "@/context/HomeReadyContext";
import { ToastProvider } from "@/context/ToastContext";
import { ClientLayout } from "./ClientLayout";

const pretendardJP = localFont({
  src: "../styles/fonts/pretendard/PretendardJPVariable.woff2",
  variable: "--font-pretendard-jp",
  display: "swap",
  preload: true,
});

/**
 * `viewport-fit: cover`가 있어야 `env(safe-area-inset-*)`가 실제 인셋을 돌려준다.
 * 이 선언이 없으면 하단 고정 요소(MainBottomNav, BottomActionArea 등)에 이미
 * 작성돼 있는 safe-area 패딩이 전부 0으로 계산되어, 노치/홈 인디케이터가 있는
 * 기기에서 버튼이 제스처 바에 가린다. 웹·앱 공통으로 적용된다.
 *
 * 확대(user-scalable)는 막지 않는다 — 같은 번들이 웹에서도 돌기 때문에
 * 확대를 막으면 웹 접근성(WCAG 1.4.4)이 함께 깨진다.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#E9E6E2", // --color-atomic-neutral-95, 네이티브/브라우저 크롬 배경
};

const SITE_TITLE = "ditto — 퀴즈로 만나는 새로운 인연";
const SITE_DESCRIPTION = "매주 12개의 질문에 답하면, 나와 같은 답을 고른 사람과 대화가 시작돼요.";
const SITE_OG_IMAGE = {
  url: "/assets/og/ditto.png",
  width: 1200,
  height: 630,
  alt: "ditto — 퀴즈로 만나는 새로운 인연",
};

/**
 * 링크 미리보기(카카오톡·X 등)는 정적 HTML 의 이 값을 읽는다. 브라우저에서는 모든 경로가 다운로드 안내로
 * 덮이므로(webGate) 기본값은 그 화면의 히어로 문구다. og:url·canonical 은 경로마다 달라서 여기 두지 않는다.
 * 이미지는 `npm run assets:og` 로 만든다.
 */
export const metadata: Metadata = {
  metadataBase: new URL("https://ditto.pics"),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  icons: {
    apple: "/assets/app/icon.svg",
  },
  openGraph: {
    type: "website",
    siteName: "ditto",
    locale: "ko_KR",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [SITE_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [SITE_OG_IMAGE.url],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  
  return (
    <html lang="ko" className={pretendardJP.variable}>
      <head>
        {process.env.NODE_ENV === "production" && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                (() => {
                  if (window.Capacitor?.isNativePlatform?.()) return;

                  window.dataLayer = window.dataLayer || [];
                  window.gtag = function gtag() { window.dataLayer.push(arguments); };
                  // 자동 page_view 끄기. js 보다 앞이어야 듣는다(이유는 analytics/gtag.ts).
                  window.gtag('set', { send_page_view: false });
                  window.gtag('js', new Date());

                  const script = document.createElement('script');
                  script.async = true;
                  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-5H9FFLPD';
                  document.head.appendChild(script);
                })();
              `,
            }}
          />
        )}
        <link rel="preload" as="image" href="/assets/logo/ditto.svg" />
        <link rel="preload" as="image" href="/assets/logo/beta-badge.svg" />
      </head>
      <body>
        <HomeReadyProvider>
          <ClientLayout>
            <ToastProvider>
              {children}
            </ToastProvider>
          </ClientLayout>
        </HomeReadyProvider>
      </body>
    </html>
  );
}
