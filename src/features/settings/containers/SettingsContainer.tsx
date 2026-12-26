"use client";

import { ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import styled from "styled-components";
import { useToast } from "@/context/ToastContext";
import { useSettings } from "@/features/settings/hooks/useSettings";
import { SETTINGS_EXTERNAL_LINKS } from "@/features/settings/model/externalLinks";
import { POLICY_VISIBILITY } from "@/features/settings/model/policyVisibility";
import type { NotificationSettingKey } from "@/features/settings/model/types";
import { clearToken } from "@/shared/lib/api/client";
import { useFeatureFlag } from "@/shared/lib/hooks/useFeatureFlag";
import { clearTokens } from "@/shared/lib/auth";
import { logoutExternal } from "@/shared/lib/api/externalApi";
import { WEB_APP_VERSION, getAppVersion } from "@/shared/lib/native/appVersion";
import { releasePushToken } from "@/shared/lib/native/pushNotifications";
import {
  ActionArea,
  ActionExtra,
  ActionTitle,
  AlertModal,
  Divider,
  Switch,
  TopNavigation,
} from "@/shared/ui";
import { useEffect, useRef, useState } from "react";

type RowConfig = {
  label: string;
  onClick: () => void;
};

type NotificationRow = { key: NotificationSettingKey; label: string };

const MATCHING_ROW: NotificationRow = { key: "matching", label: "매칭 알림" };
const CHAT_ROW: NotificationRow = { key: "chat", label: "대화 알림" };
/** 퀴즈 결과 댓글 답글 알림(기획 IMP-4 QC-05). QUIZ_COMMENT 플래그가 켜졌을 때만 보인다. */
const COMMENT_REPLY_ROW: NotificationRow = { key: "commentReply", label: "답글 알림" };
const MARKETING_ROW: NotificationRow = { key: "marketing", label: "마케팅 정보 수신" };

export function SettingsContainer() {
  const router = useRouter();
  const { showToast, removeToast } = useToast();
  const notificationToastId = useRef<string | null>(null);
  const { currentUser, notificationSettings, loading, error, updateSetting } = useSettings();
  const quizCommentEnabled = useFeatureFlag("QUIZ_COMMENT");
  const notificationRows: NotificationRow[] = quizCommentEnabled
    ? [MATCHING_ROW, CHAT_ROW, COMMENT_REPLY_ROW, MARKETING_ROW]
    : [MATCHING_ROW, CHAT_ROW, MARKETING_ROW];
  const updating = useRef(false);
  const [savingSetting, setSavingSetting] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  // 로그아웃은 몇 백 ms~수 초가 걸린다. 그 사이 "확인"이 다시 눌리면 안 된다.
  const loggingOut = useRef(false);
  // 네이티브 셸에서는 스토어 빌드 버전을, 웹에서는 기존 표시값을 그대로 쓴다.
  const [appVersion, setAppVersion] = useState(WEB_APP_VERSION);

  useEffect(() => {
    let alive = true;
    getAppVersion().then((version) => {
      if (alive) setAppVersion(version);
    });
    return () => {
      alive = false;
    };
  }, []);

  const showPreparingToast = () => {
    showToast("준비 중입니다.", "info");
  };

  /** 주소가 아직 없으면 빈 탭을 여는 대신 준비 중임을 알린다. */
  const openExternal = (url: string) => {
    if (!url) {
      showPreparingToast();
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const informationRows: RowConfig[] = [
    { label: "공지사항", onClick: () => openExternal(SETTINGS_EXTERNAL_LINKS.notice) },
    { label: "자주 묻는 질문", onClick: () => openExternal(SETTINGS_EXTERNAL_LINKS.faq) },
    { label: "가이드", onClick: () => openExternal(SETTINGS_EXTERNAL_LINKS.guide) },
    { label: "의견 보내기", onClick: () => router.push("/settings/feedback") },
    { label: "서비스 이용약관", onClick: () => router.push("/settings/terms") },
    { label: "개인정보 처리방침", onClick: () => router.push("/settings/privacy") },
    ...(POLICY_VISIBILITY.locationTerms
      ? [{ label: "위치기반 서비스 이용약관", onClick: () => router.push("/settings/location-terms") }]
      : []),
  ];

  const handleToggle = async (key: NotificationSettingKey, checked: boolean) => {
    if (updating.current) return;
    updating.current = true;
    setSavingSetting(true);
    const updated = await updateSetting(key, checked);
    updating.current = false;
    setSavingSetting(false);
    if (notificationToastId.current) removeToast(notificationToastId.current);
    if (!updated) {
      notificationToastId.current = showToast("알림 설정을 저장하지 못했어요.", "error");
      return;
    }
    if (key === "marketing") {
      const now = new Date();
      const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join(".");
      notificationToastId.current = showToast(checked
        ? `마케팅 정보 수신 동의 완료! 알찬 혜택과 소식을 전해드릴게요. (${date})`
        : `마케팅 정보 수신이 해제되었어요. 주요 서비스 알림은 계속 받아보실 수 있어요. (${date})`, "default");
    } else {
      const label = notificationRows.find((row) => row.key === key)?.label;
      notificationToastId.current = showToast(`${label}이 ${checked ? "설정되었어요" : "해제되었어요"}.`, "default");
    }
  };

  const handleLogout = async () => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    // 정리 작업을 기다리는 동안 모달을 띄워 두면 눌러도 반응이 없는 것처럼 보인다.
    setLogoutModalOpen(false);

    try {
      /**
       * 원격 푸시 해제가 **로그아웃 요청보다 먼저**다. `logoutExternal`이 끝나면
       * accessToken이 사라져 해제 API가 무인증 401 → refresh 재시도(최대 8초)
       * → 실패로 끝나고, BE에 디바이스 토큰이 남아 이 기기로 이전 계정 알림이
       * 계속 온다. 탈퇴(`WithdrawContainer`)가 같은 이유로 같은 순서를 쓴다.
       */
      await releasePushToken();
      await logoutExternal().catch(() => null);
      clearTokens();
      clearToken();
      router.replace("/");
    } finally {
      loggingOut.current = false;
    }
  };

  return (
    <Page>
      <TopNavigation label="설정" onBack={() => router.push("/profile")} />
      <Content>
        {loading && <StateText>설정을 불러오는 중...</StateText>}
        {error && <StateText>설정을 불러오지 못했어요.</StateText>}

        <Section>
          <SectionLabel>계정</SectionLabel>
          {/*
            휴대폰 번호 행은 없앴다(2026-08-30). 본인인증을 빼면서 수집을 중단했고,
            소셜 로그인도 번호를 주지 않아 항상 비어 있었다.
          */}
          <StaticRow>
            <ActionTitle>이메일</ActionTitle>
            <ValueText>{currentUser?.email ?? "-"}</ValueText>
          </StaticRow>
        </Section>

        <Divider />

        <Section>
          <SectionLabel>알림</SectionLabel>
          {notificationRows.map((row) => (
            <StaticRow key={row.key}>
              <ActionTitle>{row.label}</ActionTitle>
              <Switch
                aria-label={row.label}
                checked={Boolean(notificationSettings?.[row.key])}
                disabled={!notificationSettings || savingSetting}
                onCheckedChange={(checked) => handleToggle(row.key, checked)}
              />
            </StaticRow>
          ))}
        </Section>

        <Divider />

        <Section>
          <SectionLabel>개인정보</SectionLabel>
          <InteractiveRow onClick={() => router.push("/settings/blocks")}>
            <ActionTitle>차단 목록</ActionTitle>
            <ActionExtra>
              <Chevron aria-hidden="true" />
            </ActionExtra>
          </InteractiveRow>
        </Section>

        <Divider />

        <Section>
          <SectionLabel>정보</SectionLabel>
          {informationRows.map((row) => (
            <InteractiveRow key={row.label} onClick={row.onClick}>
              <ActionTitle>{row.label}</ActionTitle>
              <ActionExtra>
                <Chevron aria-hidden="true" />
              </ActionExtra>
            </InteractiveRow>
          ))}
          <StaticRow>
            <ActionTitle>앱 버전</ActionTitle>
            <ValueText>v{appVersion}</ValueText>
          </StaticRow>
        </Section>

        <Footer>
          <LogoutButton type="button" onClick={() => setLogoutModalOpen(true)}>
            로그아웃
          </LogoutButton>
          <WithdrawButton type="button" onClick={() => router.push("/settings/withdraw")}>
            회원탈퇴
          </WithdrawButton>
        </Footer>
      </Content>

      <AlertModal
        isOpen={logoutModalOpen}
        title="로그아웃"
        message="정말 로그아웃할까요?"
        onClose={() => setLogoutModalOpen(false)}
        cancelParams={{ text: "취소", onClick: () => setLogoutModalOpen(false) }}
        confirmParams={{ text: "확인", onClick: handleLogout }}
      />
    </Page>
  );
}

const Page = styled.div`
  min-height: 100dvh;
  background-color: var(--color-semantic-background-normal-normal);
`;

const Content = styled.main`
  width: 100%;
  max-width: var(--space-max);
  margin: 0 auto;
  padding-bottom: calc(var(--space-6) + env(safe-area-inset-bottom));
  box-sizing: border-box;
`;

const Section = styled.section`
  padding: var(--space-4) 0;
`;

const SectionLabel = styled.h2`
  margin: 0;
  padding: 0 var(--space-5) var(--space-4);
  font-size: var(--typography-heading-2-font-size);
  font-weight: var(--typography-heading-2-font-weight);
  line-height: var(--typography-heading-2-line-height);
  letter-spacing: var(--typography-heading-2-letter-spacing);
  color: var(--color-semantic-label-strong);
`;

const StaticRow = styled(ActionArea).attrs({ as: "div" })`
  box-sizing: border-box;
  cursor: default;

  &:active {
    background-color: var(--color-semantic-background-normal-normal);
  }
`;

const InteractiveRow = styled(ActionArea).attrs({ as: "button" })`
  box-sizing: border-box;
  border: 0;
  text-align: left;
  font: inherit;

  &:active {
    background-color: var(--color-semantic-background-normal-alternative);
  }
`;

const ValueText = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: var(--typography-body-1-normal-font-weight);
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const Chevron = styled(ChevronRight)`
  width: var(--space-5);
  height: var(--space-5);
  color: var(--color-semantic-label-alternative);
`;

const Footer = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4) 0;
`;

const FooterButton = styled.button`
  width: 100%;
  height: var(--space-12);
  box-sizing: border-box;
  border-radius: var(--radius-radi-4);
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: var(--typography-body-1-normal-font-weight);
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  cursor: pointer;
`;

const LogoutButton = styled(FooterButton)`
  border: 1px solid var(--color-semantic-status-negative);
  background-color: transparent;
  color: var(--color-semantic-status-negative);
`;

const WithdrawButton = styled(FooterButton)`
  border: 1px solid var(--color-semantic-line-normal-neutral);
  background-color: transparent;
  color: var(--color-semantic-label-alternative);
`;

const StateText = styled.p`
  margin: 0;
  padding: var(--space-4) var(--space-5);
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: var(--typography-body-2-normal-font-weight);
  line-height: var(--typography-body-2-normal-line-height);
  letter-spacing: var(--typography-body-2-normal-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;
