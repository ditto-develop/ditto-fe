"use client";

import type { ReactNode, RefObject } from "react";
import { ArrowDown } from "lucide-react";
import styled from "styled-components";
import { scrollListToBottom, useStayAtBottom } from "@/features/chat/hooks/useStayAtBottom";

export function ChatMessageViewport({
  listRef,
  children,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const awayFromBottom = useStayAtBottom(listRef);
  return (
    <Viewport>
      <List ref={listRef} data-cy="message-list">{children}</List>
      {awayFromBottom && (
        <LatestButton
          type="button"
          aria-label="최신 메시지로 이동"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (listRef.current) scrollListToBottom(listRef.current);
          }}
        >
          <ArrowDown aria-hidden="true" />
        </LatestButton>
      )}
    </Viewport>
  );
}

/** 이전 입장에서 읽은 메시지와 새 메시지가 모두 있을 때만 표시한다. */
export function ReadDivider() {
  return <Divider data-chat-read-divider="">여기까지 읽었어요</Divider>;
}

const Viewport = styled.div`
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
`;

const List = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: var(--space-4) var(--space-4) 0;
  display: flex;
  flex-direction: column;
  gap: var(--spacing-10px);
  background-color: var(--color-semantic-background-normal-normal);
`;

const LatestButton = styled.button`
  position: absolute;
  bottom: var(--space-3);
  right: var(--space-4);
  display: grid;
  place-items: center;
  width: var(--space-11);
  height: var(--space-11);
  padding: 0;
  border: none;
  border-radius: 50%;
  color: var(--color-semantic-label-normal);
  background: var(--color-semantic-background-elevated-alternative);
  box-shadow: var(--style-semantic-shadow-emphasize);
  cursor: pointer;
`;

const Divider = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-3);
  color: var(--color-semantic-label-alternative);
  font-size: var(--typography-label-2-font-size);
  font-weight: var(--typography-label-2-font-weight);
  line-height: var(--typography-label-2-line-height);
  letter-spacing: var(--typography-label-2-letter-spacing);

  &::before, &::after {
    content: "";
    flex: 1;
    border-top: 1px solid var(--color-semantic-line-solid-normal);
  }
`;
