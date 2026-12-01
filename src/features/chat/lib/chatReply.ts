import { parseQuizCard } from "@/features/chat/lib/quizMessage";
import type {
  ChatMessage,
  ChatMessagesPage,
  ChatMessageType,
  ChatOutgoingMessage,
  ChatParentMessage,
} from "@/features/chat/model/types";

/*
 * 답장(인용). 서버 계약은 BE 위키 Frontend-Chat-Guide 의 답장 절.
 * - 인용할 수 있는 원문: 같은 방의 회원 메시지 TEXT·IMAGE·QUIZ_CARD.
 * - 답장으로 보낼 수 있는 것: TEXT·IMAGE. 질문 카드에 parentMessageId 를 붙이면 서버가 0001 로 버린다.
 */

const QUOTABLE_TYPES: readonly ChatMessageType[] = ["TEXT", "IMAGE", "QUIZ_CARD"];

/** 원문으로 건너뛸 때 fromMessageId 구간을 다시 부르는 최대 횟수. 한 번에 최대 1000건이라 넉넉하다. */
export const MAX_LOCATE_ROUNDS = 5;

export function isQuotableMessage(message: Pick<ChatMessage, "messageType" | "senderId">): boolean {
  return message.senderId !== null && QUOTABLE_TYPES.includes(message.messageType);
}

export function toParentMessage(message: ChatMessage): ChatParentMessage | null {
  if (message.senderId === null || !isQuotableMessage(message)) return null;
  return {
    id: message.id,
    senderId: message.senderId,
    messageType: message.messageType,
    content: message.content,
    imageUrl: message.imageUrl,
  };
}

export type ChatMessageAction = "reply" | "copy";

/**
 * 길게 눌렀을 때 메뉴에 띄울 동작. 답장은 지금 보낼 수 있을 때만, 복사는 글(TEXT)만.
 * 비어 있으면 메뉴를 열지 않는다.
 */
export function getMessageActions(
  message: Pick<ChatMessage, "messageType" | "senderId">,
  canReply: boolean,
): ChatMessageAction[] {
  if (!isQuotableMessage(message)) return [];
  const actions: ChatMessageAction[] = [];
  if (canReply) actions.push("reply");
  if (message.messageType === "TEXT") actions.push("copy");
  return actions;
}

/** 답장 바·인용 블록의 원문 한 줄. 질문 카드는 문항, 사진은 "사진". */
export function getReplyPreviewText(
  parent: Pick<ChatParentMessage, "messageType" | "content">,
): string {
  if (parent.messageType === "TEXT") return parent.content;
  if (parent.messageType === "IMAGE") return "사진";
  if (parent.messageType === "QUIZ_CARD") return parseQuizCard(parent.content)?.question ?? "질문";
  return "";
}

export function getReplyThumbnailUrl(
  parent: Pick<ChatParentMessage, "messageType" | "imageUrl">,
): string | null {
  return parent.messageType === "IMAGE" ? parent.imageUrl : null;
}

/** "{보낸 사람}에게 답장". 내 메시지에 답하면 "나에게 답장". */
export function getReplyHeader(
  senderId: number,
  myUserId: number | null,
  senderNickname: string,
): string {
  return myUserId !== null && senderId === myUserId ? "나에게 답장" : `${senderNickname}에게 답장`;
}

/** STOMP SEND 본문. 답장일 때만 parentMessageId 키를 싣는다. */
export function buildOutgoingMessage(
  content: string,
  messageType: Extract<ChatMessageType, "TEXT" | "IMAGE">,
  parentMessageId: number | null,
): ChatOutgoingMessage {
  return parentMessageId === null
    ? { content, messageType }
    : { content, messageType, parentMessageId };
}

type FetchRange = (cursor: number, fromMessageId: number) => Promise<ChatMessagesPage>;

export type LocateResult = {
  found: boolean;
  /** 이번에 받아 온 메시지 전부(최신 먼저 섞여 있다). 화면 목록에 그대로 병합한다. */
  messages: ChatMessage[];
  /** 마지막 응답의 nextCursor. 받아 온 게 없으면 undefined. */
  nextCursor: number | null | undefined;
};

/**
 * 아직 불러오지 않은 원문까지 과거 구간을 이어 받는다.
 * 첫 cursor 는 지금 불러온 가장 오래된 메시지 id 다. 응답에 원문이 없으면 같은 fromMessageId 로
 * nextCursor 부터 다시 부르고, 더 볼 게 없거나 maxRounds 를 넘기면 못 찾은 것으로 끝낸다.
 */
export async function fetchMessagesUntil(
  targetId: number,
  oldestLoadedId: number,
  fetchRange: FetchRange,
  maxRounds: number = MAX_LOCATE_ROUNDS,
): Promise<LocateResult> {
  const messages: ChatMessage[] = [];
  let cursor = oldestLoadedId;
  let nextCursor: number | null | undefined = undefined;

  for (let round = 0; round < maxRounds; round += 1) {
    const page = await fetchRange(cursor, targetId);
    messages.push(...page.messages);
    nextCursor = page.nextCursor;

    if (page.messages.some((message) => message.id === targetId)) {
      return { found: true, messages, nextCursor };
    }
    if (page.nextCursor === null || page.messages.length === 0 || page.nextCursor >= cursor) break;
    cursor = page.nextCursor;
  }

  return { found: false, messages, nextCursor };
}
