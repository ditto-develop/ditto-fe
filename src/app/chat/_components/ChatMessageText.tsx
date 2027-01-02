import { Fragment } from "react";
import styled from "styled-components";

import { splitMentions } from "@/features/chat/lib/chatMention";
import type { ChatMention } from "@/features/chat/model/types";
import { linkify } from "@/shared/lib/linkify";

const NO_MENTIONS: ChatMention[] = [];

export function ChatMessageText({ content, mentions = NO_MENTIONS }: {
  content: string;
  /** 서버가 확인한 언급만 강조한다. 직접 친 `@글자`는 보통 글이다. */
  mentions?: ChatMention[];
}) {
  let offset = 0;
  const parts = linkify(content).map((part) => {
    const start = offset;
    offset += part.text.length;
    return { ...part, start };
  });

  return parts.map((part) =>
    part.type === "link" ? (
      <MessageLink key={part.start} href={part.href} target="_blank" rel="noopener noreferrer">
        {part.text}
      </MessageLink>
    ) : (
      <Fragment key={part.start}>
        {splitMentions(part.text, part.start, mentions).map((segment, index) =>
          segment.isMention ? <Mention key={index}>{segment.text}</Mention> : segment.text,
        )}
      </Fragment>
    ),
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
