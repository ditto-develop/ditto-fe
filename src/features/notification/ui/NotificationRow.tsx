"use client";

import styled from "styled-components";

import { formatNotificationTime } from "@/features/notification/lib/notificationTime";
import { toNotificationIcon } from "@/features/notification/model/notificationMeta";
import type { NotificationItem } from "@/features/notification/model/types";
import { Icon } from "@/shared/ui";

interface NotificationRowProps {
  item: NotificationItem;
  /** 목록 전체가 공유하는 기준 시각. 렌더 중 Date.now()를 읽지 않기 위해 주입받는다. */
  now: number;
  /** 이번에 처음 본 알림. 배경을 도드라지게 두고 제목 줄 끝에 점을 찍는다. */
  isNew: boolean;
  onSelect: (item: NotificationItem) => void;
}

/**
 * Figma 7.2 [2508:31679] — 알림 한 줄.
 * 이미 본 알림은 background/normal/alternative로 가라앉히고,
 * 새 알림은 페이지 배경과 같은 톤으로 도드라지게 둔다.
 */
export function NotificationRow({ item, now, isNew, onSelect }: NotificationRowProps) {
  return (
    <Row type="button" $isNew={isNew} onClick={() => onSelect(item)}>
      <IconSlot>
        {/* 모르는 type도 기본 아이콘으로 반드시 그린다. 건너뛰면 알림이 사라진다. */}
        <Icon name={toNotificationIcon(item.type)} size={20} />
      </IconSlot>
      <Texts>
        <TitleLine>
          <Title>{item.title}</Title>
          {isNew && <NewDot role="img" aria-label="새 알림" />}
        </TitleLine>
        {item.body && <Body>{item.body}</Body>}
        <Time>{formatNotificationTime(item.createdAt, now)}</Time>
      </Texts>
    </Row>
  );
}

const Row = styled.button<{ $isNew: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-4);
  border: none;
  border-bottom: var(--spacing-1px) solid var(--color-semantic-background-normal-alternative);
  box-sizing: border-box;
  text-align: left;
  cursor: pointer;
  background-color: ${({ $isNew }) =>
    $isNew
      ? "var(--color-semantic-background-normal-normal)"
      : "var(--color-semantic-background-normal-alternative)"};
`;

const IconSlot = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: var(--space-6);
  flex-shrink: 0;
  color: var(--color-semantic-line-solid-normal);
`;

const Texts = styled.span`
  display: flex;
  flex: 1 0 0;
  min-width: 0;
  flex-direction: column;
  gap: var(--space-1);
`;

/* 점은 제목 줄에만 자리를 차지한다. 본문 옆에 두면 점이 꺼질 때 본문 줄바꿈이 바뀐다. */
const TitleLine = styled.span`
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
`;

/* 제목 첫 줄(24px)의 가운데에 맞춘다. */
const NewDot = styled.span`
  width: var(--space-2);
  height: var(--space-2);
  margin-top: var(--space-2);
  flex-shrink: 0;
  border-radius: 50%;
  background-color: var(--color-semantic-status-negative);
`;

const Title = styled.span`
  flex: 1 0 0;
  min-width: 0;
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Body = styled.span`
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 500;
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-neutral);
`;

const Time = styled.span`
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 500;
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;
