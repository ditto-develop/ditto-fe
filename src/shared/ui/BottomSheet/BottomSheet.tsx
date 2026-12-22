"use client";

import type React from 'react';
import { useBodyScrollLock } from '@/shared/hooks/useBodyScrollLock';
import styled, { keyframes } from 'styled-components';
import { Heading2Bold, Label1Normal } from "@/shared/ui";
import { useBackClose } from "@/shared/hooks/useBackClose";

interface BottomSheetProps {
  title: string;
  subTitle?: string;
  detail: React.ReactNode;
  closer: () => void;
}

const BottomSheet = ({ title, subTitle, detail, closer }: BottomSheetProps) => {
  // 이 컴포넌트는 열려 있는 동안만 마운트된다 — OS 뒤로가기로도 닫히게 한다.
  useBackClose(true, closer);

  useBodyScrollLock(true);

  return (
    <Overlay onClick={closer}>
      <SheetContainer onClick={(e) => e.stopPropagation()}>
        {/* 상단 핸들바 */}
        <HandleBar />

        {/* 헤더 */}
        <Header>
          <TextGroup>
            <Heading2Bold>{title}</Heading2Bold>
            <Label1Normal $color='var(--color-semantic-label-neutral)'>{subTitle}</Label1Normal>
          </TextGroup>
          <CloseButton type="button" aria-label="닫기" onClick={closer}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M18 6L6 18" stroke="var(--color-semantic-label-strong)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M6 6L18 18" stroke="var(--color-semantic-label-strong)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </CloseButton>
        </Header>

        {/* 내용 */}
        <ContentBody>
          {detail}
        </ContentBody>
      </SheetContainer>
    </Overlay>
  );
};

export { BottomSheet };

// --- Animations ---

const slideUp = keyframes`
  from {
    transform: translateY(100%);
  }
  to {
    transform: translateY(0);
  }
`;

const fadeIn = keyframes`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`;

// --- Styled Components ---

const Overlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: var(--color-semantic-material-dimmer);
  z-index: 2000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  // 마운트 시 자동으로 페이드인 실행
  animation: ${fadeIn} var(--bottom-sheet-fade-duration, 300ms) ease-out forwards;
`;

const SheetContainer = styled.div`
  box-sizing: border-box;
  width: 100%;
  max-width: 600px;
  background-color: var(--color-semantic-background-normal-normal);
  border-top-left-radius: 20px;
  border-top-right-radius: 20px;
  padding: 24px 20px 40px 20px;
  /* 하단 앵커라 시트 바닥이 홈 인디케이터에 가린다. 40px 여백에 인셋을 더한다. */
  padding-bottom: calc(40px + env(safe-area-inset-bottom, 0px));
  box-shadow: var(--style-semantic-shadow-heavy);
  
  display: flex;
  flex-direction: column;
  gap: 20px;
  position: relative;

  // 마운트 시 자동으로 슬라이드 업 실행 (state 의존성 제거)
  animation: ${slideUp} var(--bottom-sheet-slide-duration, 300ms) cubic-bezier(0.25, 1, 0.5, 1) forwards;
`;

const HandleBar = styled.div`
  width: 40px;
  height: 4px;
  background-color: var(--color-semantic-line-solid-neutral);
  border-radius: 2px;
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
`;

const Header = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-top: 10px;
`;

const TextGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const CloseButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px; 
  height: 32px; 
`;

const ContentBody = styled.div`
  width: 100%;
`;
