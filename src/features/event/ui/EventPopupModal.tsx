"use client";

import styled from "styled-components";

import type { HomeEvent } from "@/features/event/model/events";
import { useBackClose } from "@/shared/hooks/useBackClose";
import { Body1Normal, Body2Normal, Button, Caption1, Icon, Title3 } from "@/shared/ui";

interface EventPopupModalProps {
  event: HomeEvent | null;
  onParticipate: () => void;
  onNeverShow: () => void;
  onClose: () => void;
}

/**
 * 홈 이벤트 팝업(Figma "디토 이벤트 팝업 / Mobile").
 * 바깥(딤) 탭으로는 닫지 않는다 — 스크롤하다 스친 탭에 닫히면 "다시 보지 않기"를 고를 기회가 없다.
 * OS 뒤로가기는 [닫기]와 같다.
 */
export function EventPopupModal({ event, onParticipate, onNeverShow, onClose }: EventPopupModalProps) {
  useBackClose(event !== null, onClose);

  if (!event) return null;

  return (
    <Overlay>
      <Card role="dialog" aria-modal="true" aria-labelledby="event-popup-title" data-testid="event-popup">
        <Content>
          <TreeIcon name="content.tree" size={28} />
          <Badge>{event.badge}</Badge>
          <Title id="event-popup-title">{event.title}</Title>
          <Description $color="var(--color-semantic-label-alternative)">{event.description}</Description>
          <Details>
            {event.details.map((detail) => (
              <DetailRow key={detail.label}>
                <DetailLabel>{detail.label}</DetailLabel>
                <DetailValue>{detail.value}</DetailValue>
              </DetailRow>
            ))}
          </Details>
          <CtaButton type="button" $variant="solid" $theme="primary" $size="large" onClick={onParticipate}>
            {event.ctaLabel}
            <Icon name="navigation.arrowUpRight" size={18} />
          </CtaButton>
        </Content>
        <Footer>
          <FooterButton type="button" $align="center" $tone="assistive" onClick={onNeverShow}>
            다시 보지 않기
          </FooterButton>
          <FooterButton type="button" $align="center" $tone="alternative" onClick={onClose}>
            닫기
          </FooterButton>
        </Footer>
      </Card>
    </Overlay>
  );
}

/* AlertModal 과 같은 층·딤. 다른 모달과 동시에 뜨지 않게 홈에서 순서를 잡는다(useEventPopup). */
const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--space-7);
  background-color: var(--color-semantic-material-dimmer);
`;

const Card = styled.div`
  width: 100%;
  max-width: 335px;
  border-radius: 24px;
  overflow: hidden;
  background-color: var(--color-semantic-background-elevated-normal);
  box-shadow: var(--style-semantic-shadow-heavy);
  /* 한국어 문장이 어절 가운데서 끊기지 않게 한다. */
  word-break: keep-all;
`;

const Content = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  /* 정보 박스·버튼이 카드 가장자리에서 24px 들어온다 — 혜택 한 줄이 줄바꿈 없이 들어가게(디자인 2차). */
  padding: var(--space-6);
  text-align: center;
`;

const TreeIcon = styled(Icon)`
  color: var(--color-semantic-label-normal);
  margin-bottom: var(--space-2);
`;

const Badge = styled(Caption1)`
  padding: var(--space-1) var(--space-4);
  border-radius: 999px;
  border: 1px solid var(--color-semantic-line-normal-alternative);
  background-color: var(--color-semantic-background-elevated-alternative);
  box-shadow: var(--style-semantic-shadow-normal);
  color: var(--color-semantic-label-neutral);
  font-weight: 500;
`;

const Title = styled(Title3)`
  margin-top: var(--space-1);
  font-weight: 700;
  color: var(--color-semantic-label-normal);
`;

const Description = styled(Body2Normal)`
  white-space: pre-line;
`;

const Details = styled.dl`
  box-sizing: border-box;
  width: 100%;
  margin: var(--space-4) 0 var(--space-2);
  padding: var(--space-4) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  border-radius: 16px;
  border: 1px solid var(--color-semantic-line-normal-alternative);
  background-color: var(--color-semantic-background-elevated-alternative);
  box-shadow: var(--style-semantic-shadow-normal);
  text-align: left;
`;

const DetailRow = styled.div`
  display: flex;
  gap: var(--space-5);
`;

const DetailLabel = styled(Body2Normal).attrs({ as: "dt" })`
  flex-shrink: 0;
  color: var(--color-semantic-label-alternative);
`;

const DetailValue = styled(Body2Normal).attrs({ as: "dd" })`
  margin: 0;
  min-width: 0;
  font-weight: 700;
  color: var(--color-semantic-label-normal);
`;

const CtaButton = styled(Button)`
  width: 100%;
  height: 52px;
  font-weight: 700;
`;

const Footer = styled.div`
  display: flex;
  border-top: 1px solid var(--color-semantic-line-normal-normal);

  & > button + button {
    border-left: 1px solid var(--color-semantic-line-normal-normal);
  }
`;

const FooterButton = styled(Body1Normal).attrs({ as: "button" })<{ $tone: "assistive" | "alternative" }>`
  flex: 1;
  height: 52px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
  font-family: inherit;
  color: ${({ $tone }) =>
    $tone === "assistive" ? "var(--color-semantic-label-assistive)" : "var(--color-semantic-label-alternative)"};

  &:active {
    background-color: var(--color-semantic-fill-normal);
  }
`;
