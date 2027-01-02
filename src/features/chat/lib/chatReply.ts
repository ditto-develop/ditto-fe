import { parseQuizCard } from "@/features/chat/lib/quizMessage";
import type {
  ChatMention,
  ChatMessage,
  ChatMessageType,
  ChatMessagesPage,
  ChatOutgoingMessage,
  ChatParentMessage,
} from "@/features/chat/model/types";

/*
 * 답장(인용) 순수 로직. 서버 계약은 BE 위키 Frontend-Chat-Guide 답장 절에 있다.
 * 회원이 보낸 TEXT·IMAGE·QUIZ_CARD 만 인용할 수 있다.
 */

const QUOTABLE_TYPES: readonly ChatMessageType[] = ["TEXT", "IMAGE", "QUIZ_CARD"];

/** 한 번에 최대 1000건이 오므로 이 정도면 넉넉하다. */
const MAX_FETCH_UNTIL_ROUNDS = 5;

export type ChatMessageAction = "reply" | "copy";

/** 답장 바와 말풍선 속 인용이 같이 그리는 원문 요약. */
export type ChatReplyPreview = {
  header: string;
  previewText: string;
  thumbnailUrl: string | null;
};

/** 입력창 위 답장 바. 바뀔 때마다 입력창에 포커스를 주려고 원문 id 를 함께 둔다. */
export type ReplyBarState = ChatReplyPreview & { messageId: number; onClose: () => void };

function isQuotableMessage(message: Pick<ChatMessage, "messageType" | "senderId">): boolean {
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

/** 답장은 지금 보낼 수 있을 때만, 복사는 글만 된다. 비어 있으면 메뉴를 열지 않는다. */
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

export function toReplyPreview(
  parent: ChatParentMessage,
  myUserId: number | null,
  senderNickname: string,
): ChatReplyPreview {
  return {
    header: getReplyHeader(parent.senderId, myUserId, senderNickname),
    previewText: getReplyPreviewText(parent),
    thumbnailUrl: parent.messageType === "IMAGE" ? parent.imageUrl : null,
  };
}

/** "수민에게 답장". 내 메시지에 답하면 "나에게 답장". */
function getReplyHeader(senderId: number, myUserId: number | null, senderNickname: string): string {
  return myUserId !== null && senderId === myUserId ? "나에게 답장" : `${senderNickname}에게 답장`;
}

function getReplyPreviewText(parent: Pick<ChatParentMessage, "messageType" | "content">): string {
  if (parent.messageType === "TEXT") return parent.content;
  if (parent.messageType === "IMAGE") return "사진";
  if (parent.messageType === "QUIZ_CARD") return parseQuizCard(parent.content)?.question ?? "질문";
  return "";
}

/**
 * STOMP SEND 본문. 답장일 때만 parentMessageId 를, 언급이 있을 때만 mentions 를 싣는다.
 * 질문 카드는 답장이 될 수 없어 여기를 거치지 않는다(서버가 0001 로 버린다).
 */
export function buildOutgoingMessage(
  content: string,
  messageType: Extract<ChatMessageType, "TEXT" | "IMAGE">,
  parentMessageId: number | null,
  mentions: ChatMention[] = [],
): ChatOutgoingMessage {
  return {
    content,
    messageType,
    ...(parentMessageId !== null && { parentMessageId }),
    ...(mentions.length > 0 && { mentions }),
  };
}

type FetchMessagesRange = (cursor: number, fromMessageId: number) => Promise<ChatMessagesPage>;

type FetchMessagesUntilResult = {
  found: boolean;
  /** 이번에 받아 온 메시지 전부. 화면 목록에 그대로 병합한다. */
  messages: ChatMessage[];
  /** 마지막 응답의 nextCursor. 받아 온 게 없으면 undefined. */
  nextCursor: number | null | undefined;
};

/**
 * 아직 불러오지 않은 원문까지 과거 구간을 이어 받는다. 첫 cursor 는 지금 불러온 가장 오래된 메시지 id 다.
 * 응답에 원문이 없으면 같은 fromMessageId 로 nextCursor 부터 다시 부르고, 더 볼 게 없거나
 * maxRounds 를 넘기면 못 찾은 것으로 끝낸다.
 */
export async function fetchMessagesUntil(
  targetId: number,
  oldestLoadedId: number,
  fetchRange: FetchMessagesRange,
  maxRounds: number = MAX_FETCH_UNTIL_ROUNDS,
): Promise<FetchMessagesUntilResult> {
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
