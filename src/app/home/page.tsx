"use client";

import styled from "styled-components";
import { MainHeader } from "./MainHeader";
import { MainSection } from "./MainSection";
import { MainBottomNav } from "./MainBottomNav";
import { Suspense } from "react";
import { usePendingReviewPrompt } from "@/features/rating/hooks/usePendingReviewPrompt";
import { PendingReviewPromptModal } from "@/features/rating/ui/PendingReviewPromptModal";
import { useEventPopup } from "@/features/event/hooks/useEventPopup";
import { EventPopupModal } from "@/features/event/ui/EventPopupModal";

const MainContainer = styled.div`
  width: 100%;
  min-height: 100dvh;
  background-color: var(--color-semantic-background-normal-alternative);
  padding: 0 16px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
`;

export default function Main() {
  const reviewPrompt = usePendingReviewPrompt();
  // 미평가 유도가 먼저다. 그 모달이 끝난 뒤에 이벤트 팝업을 띄운다.
  const eventPopup = useEventPopup(reviewPrompt.settled);

  return (
    <MainContainer>
      <MainHeader />
      <Suspense>
        <MainSection />
      </Suspense>
      <MainBottomNav />
      <PendingReviewPromptModal
        review={reviewPrompt.review}
        onStart={reviewPrompt.start}
        onSkip={reviewPrompt.skip}
      />
      <EventPopupModal
        event={eventPopup.event}
        onParticipate={eventPopup.participate}
        onHideForDay={eventPopup.hideForDay}
        onClose={eventPopup.close}
      />
    </MainContainer>
  );
}