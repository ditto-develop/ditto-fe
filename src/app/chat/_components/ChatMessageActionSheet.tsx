"use client";

import styled, { keyframes } from "styled-components";

import type { ChatMessageAction } from "@/features/chat/lib/chatReply";
import { useBackClose } from "@/shared/hooks/useBackClose";
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock";

const ACTION_LABEL: Record<ChatMessageAction, string> = {
  reply: "답장",
  copy: "복사",
};

type ChatMessageActionSheetProps = {
  actions: ChatMessageAction[];
  /** 키보드가 화면 아래를 가린 높이(px). 메뉴를 그만큼 올린다. */
  keyboardInset: number;
  onSelect: (action: ChatMessageAction) => void;
  onClose: () => void;
};

/** 말풍선을 길게 누르면 뜨는 메뉴. 배치는 ChatMenuBottomSheet 를 따른다. */
export function ChatMessageActionSheet({
  actions,
  keyboardInset,
  onSelect,
  onClose,
}: ChatMessageActionSheetProps) {
  // 열려 있는 동안만 마운트된다. OS 뒤로가기로도 닫히게 한다.
  useBackClose(true, onClose);
  useBodyScrollLock(true);

  return (
    <Overlay $keyboardInset={keyboardInset} onClick={onClose}>
      <Sheet role="menu" data-cy="message-action-sheet" onClick={(event) => event.stopPropagation()}>
        <Navigation>
          <Handle />
        </Navigation>
        <Contents $keyboardOpen={keyboardInset > 0}>
          {actions.map((action) => (
            <MenuItem
              key={action}
              type="button"
              role="menuitem"
              data-cy={`message-action-${action}`}
              onClick={() => onSelect(action)}
            >
              <MenuText>{ACTION_LABEL[action]}</MenuText>
            </MenuItem>
          ))}
        </Contents>
      </Sheet>
    </Overlay>
  );
}

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

const slideUp = keyframes`
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
`;

const Overlay = styled.div<{ $keyboardInset: number }>`
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: ${({ $keyboardInset }) => $keyboardInset}px;
  background-color: var(--color-semantic-material-dimmer);
  animation: ${fadeIn} 0.2s ease-out forwards;
`;

const Sheet = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  overflow: hidden;
  border-top-left-radius: var(--space-3);
  border-top-right-radius: var(--space-3);
  background-color: var(--color-semantic-background-elevated-normal);
  animation: ${slideUp} 0.3s cubic-bezier(0.25, 1, 0.5, 1) forwards;
`;

const Navigation = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: var(--space-3);
`;

const Handle = styled.div`
  width: var(--space-10);
  height: var(--space-1);
  border-radius: var(--space-1);
  background-color: var(--color-semantic-fill-strong);
`;

const Contents = styled.div<{ $keyboardOpen: boolean }>`
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5) calc(var(--space-5) + env(safe-area-inset-right, 0px))
    ${({ $keyboardOpen }) =>
      $keyboardOpen ? "var(--space-5)" : "calc(var(--space-5) + env(safe-area-inset-bottom, 0px))"}
    calc(var(--space-5) + env(safe-area-inset-left, 0px));
  box-sizing: border-box;
`;

const MenuItem = styled.button`
  display: flex;
  align-items: center;
  width: 100%;
  padding: var(--space-3) 0;
  border: none;
  background: none;
  text-align: left;
  cursor: pointer;

  &:active {
    opacity: var(--color-atomic-opacity-74);
  }
`;

const MenuText = styled.span`
  font-family: var(--typography-font-family);
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: var(--typography-body-1-normal-font-weight);
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
`;
