import type { ChatMention } from "@/features/chat/model/types";

/** 입력창에 쓰는 글과 그 안에서 고른 언급. 위치는 글 기준 UTF-16 단위다. */
export type MentionDraft = { content: string; mentions: ChatMention[] };

export type MentionSegment = { text: string; isMention: boolean };

/**
 * 글이 바뀌면 언급 위치를 옮긴다. 바뀐 구간에 걸친 언급은 닉네임이 깨졌으므로 뺀다.
 * 바뀐 구간은 앞뒤로 같은 글자를 걷어 내고 남은 가운데다.
 */
export function moveMentions(previous: string, next: string, mentions: ChatMention[]): ChatMention[] {
  if (mentions.length === 0 || previous === next) return mentions;

  const shorter = Math.min(previous.length, next.length);
  let head = 0;
  while (head < shorter && previous[head] === next[head]) head += 1;
  let tail = 0;
  while (
    tail < shorter - head &&
    previous[previous.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail += 1;
  }

  const changedEnd = previous.length - tail;
  const delta = next.length - previous.length;
  return mentions.flatMap((mention) => {
    if (mention.end <= head) return [mention];
    if (mention.start >= changedEnd) {
      return [{ ...mention, start: mention.start + delta, end: mention.end + delta }];
    }
    return [];
  });
}

/** 보낼 때 앞뒤 공백을 떼고 언급 위치도 맞춘다. */
export function trimDraft({ content, mentions }: MentionDraft): MentionDraft {
  const leading = content.length - content.trimStart().length;
  return {
    content: content.trim(),
    mentions: mentions.map((mention) => ({
      ...mention,
      start: mention.start - leading,
      end: mention.end - leading,
    })),
  };
}

/** 본문 조각을 언급과 나머지로 나눈다. offset 은 조각이 본문에서 시작하는 자리다(링크를 먼저 떼어 낸 뒤라 필요하다). */
export function splitMentions(text: string, offset: number, mentions: ChatMention[]): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let cursor = 0;
  for (const mention of [...mentions].sort((left, right) => left.start - right.start)) {
    const start = mention.start - offset;
    const end = mention.end - offset;
    if (start < cursor || end > text.length || start >= end) continue;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), isMention: false });
    segments.push({ text: text.slice(start, end), isMention: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), isMention: false });
  return segments;
}
