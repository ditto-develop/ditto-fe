"use client";

import styled from "styled-components";

import type { ChatReplyPreview } from "@/features/chat/lib/chatReply";
import { Icon } from "@/shared/ui";

type ChatReplyBarProps = ChatReplyPreview & {
  onClose: () => void;
};

/** 입력창 바로 위에 붙는 답장 대상. ×로 떼면 평소 입력창으로 돌아간다. */
export function ChatReplyBar({ header, preview, thumbnailUrl, onClose }: ChatReplyBarProps) {
  return (
    <Bar data-cy="chat-reply-bar">
      <TextColumn>
        <Header>{header}</Header>
        <Preview>{preview}</Preview>
      </TextColumn>
      {thumbnailUrl && <Thumbnail src={thumbnailUrl} alt="" />}
      <CloseButton
        type="button"
        aria-label="답장 취소"
        // 입력창 포커스를 지켜 키보드가 닫히지 않게 한다(ChatInput 전송 버튼과 같은 이유).
        onMouseDown={(event) => event.preventDefault()}
        onClick={onClose}
      >
        <Icon name="navigation.close" size={18} />
      </CloseButton>
    </Bar>
  );
}

const Bar = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  box-sizing: border-box;
  border-radius: var(--space-3);
  background-color: var(--color-semantic-static-white);
`;

const Thumbnail = styled.img`
  flex-shrink: 0;
  width: var(--space-10);
  height: var(--space-10);
  border-radius: var(--space-2);
  object-fit: cover;
  background-color: var(--color-semantic-fill-normal);
`;

const TextColumn = styled.div`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--spacing-2px);
  min-width: 0;
`;

const Header = styled.span`
  font-family: var(--typography-font-family);
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: var(--typography-label-1-normal-font-weight);
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Preview = styled.span`
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--typography-font-family);
  font-size: var(--typography-label-2-font-size);
  font-weight: var(--typography-label-2-font-weight);
  line-height: var(--typography-label-2-line-height);
  letter-spacing: var(--typography-label-2-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const CloseButton = styled.button`
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  /* 아이콘은 18px 이라 누르는 칸을 넓히고, 늘어난 만큼 바깥 여백으로 되돌린다. */
  padding: var(--space-3);
  margin: calc(-1 * var(--space-3));
  border: none;
  background: none;
  cursor: pointer;
  color: var(--color-semantic-label-normal);
`;
