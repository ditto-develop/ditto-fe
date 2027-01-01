import { Fragment } from "react";
import styled from "styled-components";

import { linkify } from "@/shared/lib/linkify";

export function ChatMessageText({ content, highlightMentions = false }: {
  content: string;
  highlightMentions?: boolean;
}) {
  return linkify(content).map((part, index) =>
    part.type === "link" ? (
      <MessageLink key={index} href={part.href} target="_blank" rel="noopener noreferrer">
        {part.text}
      </MessageLink>
    ) : (
      <Fragment key={index}>{highlightMentions ? renderMentions(part.text) : part.text}</Fragment>
    ),
  );
}

// 링크를 먼저 분리한 뒤 본문에서만 @닉네임을 강조한다.
function renderMentions(text: string) {
  return text.split(/(^|\s)(@[a-zA-Z0-9가-힣]{2,10})(?=$|[\s,.!?])/).map((part, index) =>
    index % 3 === 2 ? <Mention key={index}>{part}</Mention> : part,
  );
}

const Mention = styled.strong`
  font-weight: var(--typography-headline-2-font-weight);
`;

const MessageLink = styled.a`
  color: inherit;
  text-decoration: underline;
  overflow-wrap: anywhere;
`;
