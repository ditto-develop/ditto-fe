"use client";

import type { ReactNode } from "react";
import styled, { keyframes } from "styled-components";

import { useBackClose } from "@/shared/hooks/useBackClose";
import { useBodyScrollLock } from "@/shared/hooks/useBodyScrollLock";

type QuizCommentSheetProps = {
  label: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
};

/**
 * 댓글 화면의 아래 시트 틀. 내용 아래에 회색 '닫기' 버튼을 둔다(시안 ⋯ 메뉴·프로필 시트).
 * 열려 있는 동안만 마운트한다. 배치는 ChatMessageActionSheet 를 따른다.
 */
export function QuizCommentSheet({ label, onClose, children, testId }: QuizCommentSheetProps) {
  useBackClose(true, onClose);
  useBodyScrollLock(true);

  return (
    <Overlay onClick={onClose}>
      <Sheet role="dialog" aria-label={label} data-testid={testId} onClick={(event) => event.stopPropagation()}>
        <Navigation>
          <Handle />
        </Navigation>
        <Body>{children}</Body>
        <Footer>
          <CloseButton type="button" onClick={onClose}>
            닫기
          </CloseButton>
        </Footer>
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

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background-color: var(--color-semantic-material-dimmer);
  animation: ${fadeIn} 0.2s ease-out forwards;
`;

const Sheet = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--space-max);
  max-height: 85dvh;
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

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-5);
`;

/* 내용이 길어 스크롤될 때 닫기 버튼 위에서 잘린 게 아니라 이어진다는 걸 선으로 보인다. */
const Footer = styled.div`
  border-top: 1px solid var(--color-semantic-line-normal-alternative);
  padding: var(--space-4) var(--space-5) calc(var(--space-5) + env(safe-area-inset-bottom, 0px));
`;

const CloseButton = styled.button`
  width: 100%;
  height: var(--space-12);
  border: none;
  border-radius: var(--space-3);
  background-color: var(--color-semantic-fill-normal);
  font-family: inherit;
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-body-1-normal-line-height);
  color: var(--color-semantic-label-normal);
  cursor: pointer;
`;
