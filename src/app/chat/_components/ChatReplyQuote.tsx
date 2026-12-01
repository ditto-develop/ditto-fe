"use client";

import styled from "styled-components";

import { Divider } from "@/shared/ui";

export type ChatMessageQuote = {
  /** "수민에게 답장" / "나에게 답장" */
  header: string;
  preview: string;
  thumbnailUrl: string | null;
  /** 누르면 원문으로 건너뛴다. */
  onClick?: () => void;
};

/** 답장 말풍선 맨 위의 인용. 원문 미리보기 아래에 구분선을 긋고 답장 본문이 이어진다. */
export function ChatReplyQuote({ header, preview, thumbnailUrl, onClick }: ChatMessageQuote) {
  return (
    <>
      <QuoteButton
        type="button"
        onClick={onClick}
        disabled={!onClick}
        aria-label={`${header}, 원문 보기`}
        data-cy="chat-reply-quote"
      >
        <QuoteText>
          <QuoteHeader>{header}</QuoteHeader>
          <QuotePreview>{preview}</QuotePreview>
        </QuoteText>
        {thumbnailUrl && <QuoteThumbnail src={thumbnailUrl} alt="" />}
      </QuoteButton>
      <QuoteDivider />
    </>
  );
}

const QuoteButton = styled.button`
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  text-align: left;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`;

const QuoteText = styled.span`
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--spacing-2px);
  min-width: 0;
`;

const QuoteHeader = styled.span`
  font-family: var(--typography-font-family);
  font-size: var(--typography-caption-1-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-neutral);
`;

const QuotePreview = styled.span`
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--typography-font-family);
  font-size: var(--typography-caption-1-font-size);
  font-weight: var(--typography-caption-1-font-weight);
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const QuoteThumbnail = styled.img`
  flex-shrink: 0;
  width: var(--space-9);
  height: var(--space-9);
  border-radius: var(--space-1);
  object-fit: cover;
  background-color: var(--color-semantic-fill-normal);
`;

const QuoteDivider = styled(Divider)`
  margin: var(--space-2) 0;
`;
