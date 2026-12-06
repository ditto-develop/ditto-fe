"use client";

import styled from "styled-components";

import { SETTINGS_EXTERNAL_LINKS } from "@/features/settings/model/externalLinks";
import { trackEvent } from "@/shared/lib/analytics";
import { useFeatureFlag } from "@/shared/lib/hooks/useFeatureFlag";
import { Body1Bold, BottomSheet, Button, Label1Normal } from "@/shared/ui";

interface WeeklyGuideSheetProps {
  onClose: () => void;
}

interface GuideStep {
  id: number;
  title: string;
  description: string;
}

/**
 * 한 주가 어떻게 흘러가는지. 타임라인 세 단계와 같은 순서·요일이다.
 * 시각은 서버 규칙(응답 마감 수 23:59:59, 매칭 목 00:01, 그룹 응답 마감 금 00:00)을 따른다 —
 * 규칙이 바뀌면 여기와 노션 가이드를 함께 고친다.
 */
const STEPS: readonly GuideStep[] = [
  {
    id: 1,
    title: "월~수 · 퀴즈",
    description: "1:1과 그룹 중 한 가지 퀴즈를 골라 풀어요. 수요일 23:59에 마감돼요.",
  },
  {
    id: 2,
    title: "목 · 매칭",
    description:
      "목요일 0시에 답이 잘 맞는 상대를 찾아드려요. 그룹 초대는 금요일 0시까지 거절하지 않으면 함께하게 돼요.",
  },
  {
    id: 3,
    title: "금~일 · 대화",
    description: "매칭된 상대와 일요일까지 대화해요. 다음 주 월요일에 새 퀴즈가 열려요.",
  },
];

/** 시크릿 매칭(IMP-2)이 켜진 주에만 보이는 한 줄. 플래그가 꺼져 있으면 없는 기능을 안내하지 않는다. */
const SECRET_NOTE =
  "이번 주 매칭이 안 됐다면 1:1 퀴즈를 풀고 금·토 20:00 시크릿 매칭에서 한 번 더 상대를 만날 수 있어요.";

/**
 * 홈 타임라인 제목 옆 ? 로 여는 이용 가이드.
 *
 * 노션으로 바로 보내지 않는 이유: 앱에서는 외부 브라우저로 나가 앱을 떠나게 되고, "지금 뭘 하면 되지?"
 * 정도의 질문엔 몇 줄이면 충분하다. 자세한 내용은 맨 아래 버튼으로 설정 > 가이드와 같은 노션 문서를 연다.
 */
export function WeeklyGuideSheet({ onClose }: WeeklyGuideSheetProps) {
  const secretMatchingEnabled = useFeatureFlag("SECRET_MATCHING");

  const openDetail = () => {
    trackEvent("guide_detail_open", { entry: "home_timeline" });
    window.open(SETTINGS_EXTERNAL_LINKS.guide, "_blank", "noopener,noreferrer");
  };

  return (
    <BottomSheet
      title="디토는 매주 이렇게 진행돼요"
      subTitle="매주 월요일에 새로 시작해요."
      closer={onClose}
      detail={
        <Body>
          <StepList>
            {STEPS.map((step) => (
              <StepItem key={step.id}>
                <StepNumber aria-hidden>{step.id}</StepNumber>
                <StepText>
                  <Body1Bold>{step.title}</Body1Bold>
                  <Label1Normal $color="var(--color-semantic-label-neutral)">{step.description}</Label1Normal>
                </StepText>
              </StepItem>
            ))}
          </StepList>
          {secretMatchingEnabled && (
            <SecretNote>
              <Label1Normal $color="var(--color-semantic-label-neutral)">{SECRET_NOTE}</Label1Normal>
            </SecretNote>
          )}
          <Button type="button" $variant="outlined" $theme="assistive" $size="large" onClick={openDetail}>
            자세한 가이드 보기
          </Button>
        </Body>
      }
    />
  );
}

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  /* 한국어 문장이 "23:59 / 에"처럼 어절 가운데서 끊기지 않게 한다. */
  word-break: keep-all;

  & > button {
    width: 100%;
  }
`;

const StepList = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
`;

const StepItem = styled.li`
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
`;

/* 타임라인의 숫자 원과 같은 모양이라 두 화면이 같은 단계를 말한다는 게 보인다. */
const StepNumber = styled.span`
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  margin-top: 2px;
  border-radius: 50%;
  background-color: var(--color-semantic-primary-normal);
  color: var(--color-semantic-static-white);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--typography-caption-1-font-size);
  font-weight: 700;
  line-height: 100%;
`;

const StepText = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
`;

const SecretNote = styled.div`
  padding: var(--space-3) var(--space-4);
  border-radius: 12px;
  background-color: var(--color-semantic-fill-normal);
`;
