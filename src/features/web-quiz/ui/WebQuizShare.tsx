"use client";

import { Instagram, Link2 } from "lucide-react";
import { useRef } from "react";
import type { ReactNode } from "react";
import styled from "styled-components";

import { useToast } from "@/context/ToastContext";
import { MINIMUM_MATCHES, formatQuizPercent } from "@/features/web-quiz/model/quiz";
import { trackEvent } from "@/shared/lib/analytics";
import type { WebQuizShareChannel } from "@/shared/lib/analytics";
import { copyText } from "@/shared/lib/copyText";
import { Body2Normal, BottomSheet, Caption1, Label1Normal } from "@/shared/ui";

const shareUrl = "https://ditto.pics/play?utm_source=share";
const shareUrlLabel = "ditto.pics/play";
// /play 의 og:image 와 같은 그림이다(scripts/generate-og-images.mjs).
const shareImageUrl = "https://ditto.pics/assets/og/web-quiz.png";
const xShareText = "12개의 선택, 하나의 만남";
// 인스타그램은 DM 내용을 미리 채우는 웹 공유 주소가 없다. 문구를 복사해 두고 DM 받은편지함을 연다(앱이 있으면 앱으로).
const instagramDirectUrl = "https://www.instagram.com/direct/inbox/";

type WebQuizShareProps = {
  probability: number;
  onClose: () => void;
};

export function WebQuizShare({ probability, onClose }: WebQuizShareProps) {
  const { showToast, removeToast } = useToast();
  const lastToastId = useRef<string | null>(null);
  const text = `나와 ${MINIMUM_MATCHES}개 이상 같은 답을 한 사람을 만날 확률은 ${formatQuizPercent(probability)}였어. 너는 몇 %일까?`;
  const message = `${text}\n${shareUrl}`;
  // X 는 확률 대신 정해진 한 줄을 올린다. 링크 카드(og:image)가 결과보다 퀴즈를 보여 준다.
  const xHref = `https://twitter.com/intent/tweet?${new URLSearchParams({ text: xShareText, url: shareUrl })}`;

  /** 토스트는 떠 있는 동안 새 호출을 무시한다. 버튼을 이어 눌러도 결과가 보이게 직전 안내를 지우고 띄운다. */
  function notify(copied: boolean, success: string, failure: string) {
    if (lastToastId.current) removeToast(lastToastId.current);
    lastToastId.current = showToast(copied ? success : failure, copied ? "success" : "error");
  }

  async function copyLink() {
    const copied = await copyText(shareUrl);
    trackEvent("web_quiz_share", { channel: "link", outcome: copied ? "copied" : "failed" });
    notify(copied, "링크를 복사했어요.", "링크를 복사하지 못했어요.");
  }

  /** 다른 앱에 직접 붙여 넣어야 할 때 문구와 링크를 함께 복사하고 어디에 붙일지 알려 준다. */
  async function copyMessageFor(channel: WebQuizShareChannel, destination: string) {
    const copied = await copyText(message);
    trackEvent("web_quiz_share", { channel, outcome: copied ? "copied" : "failed" });
    notify(copied, `공유 문구를 복사했어요. ${destination}에 붙여 넣어 주세요.`, "공유 문구를 복사하지 못했어요.");
  }

  function shareToKakao() {
    const kakao = window.Kakao;
    if (kakao?.isInitialized() && kakao.Share) {
      try {
        const link = { mobileWebUrl: shareUrl, webUrl: shareUrl };
        kakao.Share.sendDefault({
          objectType: "feed",
          content: {
            title: text,
            description: "디토 질문, 먼저 풀어보기",
            imageUrl: shareImageUrl,
            imageWidth: 1200,
            imageHeight: 630,
            link,
          },
          buttons: [{ title: "나도 풀어보기", link }],
        });
        trackEvent("web_quiz_share", { channel: "kakao", outcome: "opened" });
        return;
      } catch {
        // SDK 가 공유를 거절하면(등록되지 않은 도메인 등) 아래 복사로 넘긴다.
      }
    }
    // SDK 가 아직 없거나 광고 차단 등으로 막혔어도 버튼이 아무 일 없이 끝나지 않게 한다.
    void copyMessageFor("kakao", "카카오톡");
  }

  return (
    <ShareMotion>
      <BottomSheet
        title="링크 공유하기"
        subTitle="나와 비슷한 사람, 같이 찾아볼까요?"
        closer={onClose}
        detail={(
          <ShareContent>
            <Body2Normal $color="var(--color-semantic-label-neutral)">
              이 링크가 새로운 친구를 이어줄지도 몰라요.
            </Body2Normal>
            <ShareOptions>
              <ShareOption icon={<Link2 size={22} aria-hidden="true" />} label="링크 복사" onClick={() => void copyLink()} />
              <ShareOption icon={<KakaoGlyph />} label="카카오톡" ariaLabel="카카오톡으로 공유" onClick={shareToKakao} />
              <ShareOption
                icon={<Instagram size={22} aria-hidden="true" />}
                label="인스타그램"
                ariaLabel="인스타그램 DM으로 공유"
                href={instagramDirectUrl}
                onClick={() => void copyMessageFor("instagram", "인스타그램 DM")}
              />
              <ShareOption
                icon={<XGlyph />}
                label="X"
                ariaLabel="X에 공유"
                href={xHref}
                onClick={() => trackEvent("web_quiz_share", { channel: "x", outcome: "opened" })}
              />
            </ShareOptions>
            <MessagePreview>
              <Caption1 $color="var(--color-semantic-label-alternative)">친구에게 이렇게 보내져요</Caption1>
              <Body2Normal $color="var(--color-semantic-label-normal)">{text}</Body2Normal>
              <PreviewLink>
                <Link2 size={14} aria-hidden="true" />
                <Label1Normal as="span" $color="inherit">{shareUrlLabel}</Label1Normal>
              </PreviewLink>
            </MessagePreview>
          </ShareContent>
        )}
      />
    </ShareMotion>
  );
}

type ShareOptionProps = {
  icon: ReactNode;
  label: string;
  ariaLabel?: string;
  href?: string;
  onClick?: () => void;
};

function ShareOption({ icon, label, ariaLabel, href, onClick }: ShareOptionProps) {
  const content = (
    <>
      <ShareIcon>{icon}</ShareIcon>
      <Caption1 as="span" $color="inherit">{label}</Caption1>
    </>
  );

  if (href) {
    return (
      <ShareTarget as="a" href={href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} onClick={onClick}>
        {content}
      </ShareTarget>
    );
  }

  return (
    <ShareTarget type="button" aria-label={ariaLabel} onClick={onClick}>
      {content}
    </ShareTarget>
  );
}

function KakaoGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12.0003 3.1543C6.79576 3.1543 2.57178 6.43544 2.57178 10.4709C2.57178 12.9883 4.20291 15.1852 6.69205 16.524L5.64548 20.3614C5.62573 20.4378 5.6298 20.5183 5.65713 20.5923C5.68446 20.6662 5.73375 20.73 5.79838 20.7752C5.86302 20.8203 5.93992 20.8446 6.01876 20.8448C6.0976 20.845 6.17461 20.8211 6.23948 20.7763L10.8217 17.7309C11.2083 17.7309 11.6043 17.7969 12.0003 17.7969C17.2049 17.7969 21.4288 14.5157 21.4288 10.4709C21.4288 6.42601 17.2049 3.1543 12.0003 3.1543Z"
      />
    </svg>
  );
}

function XGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.4l-5.8-7.59-6.64 7.59H.47l8.6-9.83L0 1.15h7.59l5.25 6.93Zm-1.29 19.5h2.04L6.49 3.24H4.3Z"
      />
    </svg>
  );
}

const ShareMotion = styled.div`
  --bottom-sheet-fade-duration: 440ms;
  --bottom-sheet-slide-duration: 560ms;

  @media (prefers-reduced-motion: reduce) {
    --bottom-sheet-fade-duration: 0ms;
    --bottom-sheet-slide-duration: 0ms;
  }
`;

const ShareContent = styled.div`
  display: grid;
  gap: var(--space-6);
  word-break: keep-all;
`;

const ShareOptions = styled.div`
  display: flex;
  justify-content: center;
  gap: var(--space-6);
`;

const ShareTarget = styled.button`
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-semantic-label-neutral);
  text-decoration: none;
  cursor: pointer;

  &:focus-visible {
    outline: none;
  }

  &:focus-visible > span:first-child {
    outline: var(--spacing-2px) solid var(--color-semantic-primary-normal);
    outline-offset: var(--spacing-2px);
  }
`;

const ShareIcon = styled.span`
  display: grid;
  place-items: center;
  width: var(--space-14);
  height: var(--space-14);
  border-radius: 50%;
  background-color: var(--color-semantic-primary-normal);
  color: var(--color-semantic-inverse-label);
  transition: transform 160ms ease-out;

  ${ShareTarget}:active > & {
    transform: scale(0.94);
  }
`;

const MessagePreview = styled.div`
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border-radius: var(--space-3);
  background-color: var(--color-semantic-fill-normal);
`;

const PreviewLink = styled.span`
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-semantic-label-alternative);
`;
