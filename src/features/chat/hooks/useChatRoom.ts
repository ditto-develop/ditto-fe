"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  getChatMessages,
  getChatMessagesFrom,
  getChatRooms,
  markChatRoomRead,
  uploadChatImages,
} from "@/features/chat/api/chatApi";
import { trackEvent } from "@/shared/lib/analytics";
import type { ChatRoomType } from "@/shared/lib/analytics";
import { buildOutgoingMessage } from "@/features/chat/lib/chatReply";
import { createChatSocket, type ChatSocket } from "@/features/chat/lib/chatSocket";
import { isServerGeneratedMessage, parseQuizCard } from "@/features/chat/lib/quizMessage";
import { findReadDividerId } from "@/features/chat/lib/readDivider";
import { useOlderMessages, type LoadUntilResult } from "@/features/chat/hooks/useOlderMessages";
import { useReconnectOnResume } from "@/features/chat/hooks/useReconnectOnResume";
import { deriveRoomState } from "@/features/chat/lib/roomState";
import { getSystemPeriod } from "@/features/system/api/systemStateApi";
import { CHAT_TEXT_MAX_LENGTH } from "@/features/chat/model/constants";
import type {
  ChatConnectionStatus,
  ChatMention,
  ChatMessage,
  ChatParentMessage,
  ChatReadEvent,
  ChatOptimisticMessage,
} from "@/features/chat/model/types";
import { getMyMemberId } from "@/shared/lib/auth";

/** 리줌 시 과거로 되짚을 최대 페이지 수. 공백이 이보다 크면 사용자가 위로 스크롤해 채운다. */
const MAX_RESUME_PAGES = 5;

/**
 * 전송한 메시지의 에코를 기다리는 시간.
 *
 * /pub로 보낸 메시지가 서버 검증에 걸리면 ERROR 프레임도 응답도 없이 조용히 사라진다
 * (개방 전·종료된 방, 빈 내용, 1000자 초과, 잘못된 이미지 key). "ERROR가 없으면 성공"으로
 * 보면 만료 직후 보낸 메시지가 영원히 전송 중으로 남으므로, 에코가 이 시간 안에
 * 돌아오지 않으면 실패로 판정하고 방 상태를 다시 읽어 원인을 가린다.
 */
const SEND_ECHO_TIMEOUT_MS = 5000;
/** 끊긴 상태에서 재시도를 누르면 다시 붙을 때까지 기다린다. 이만큼 지나도 못 붙으면 실패로 되돌린다. */
const RETRY_RECONNECT_TIMEOUT_MS = 15000;

/**
 * 질문 카드 전송 결과. `duplicate` 는 이미 올라온 문항이라 서버가 카드를 버렸다는 뜻이다(7007) —
 * 덧붙인 한마디는 서버가 이미 저장했으므로 다시 보내지 않는다.
 */
export type QuizCardSendResult = "sent" | "duplicate";

type PendingQuizCard = {
  resolve: (result: QuizCardSendResult) => void;
  reject: (error: Error) => void;
  timeoutId: ReturnType<typeof setTimeout>;
};

type PendingSend = {
  localId: string;
  content: string;
  messageType: ChatOptimisticMessage["messageType"];
  timeoutId: ReturnType<typeof setTimeout>;
};

type UseChatRoomResult = {
  /** 오래된 → 최신 순. 화면에 그대로 쌓으면 된다. */
  messages: ChatMessage[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  loadingOlder: boolean;
  loadOlder: () => Promise<void>;
  loadUntilMessage: (messageId: number) => Promise<LoadUntilResult>;
  /** 화면에 실제로 노출된 마지막 메시지까지만 서버 읽음 커서를 올린다. */
  markReadThrough: (messageId: number) => void;
  /** 입장 직전에 읽은 지점. 방 안에서 새로 읽어도 구분선은 옮기지 않는다. */
  readOnEntry: number | null;
  status: ChatConnectionStatus;
  sending: boolean;
  /** parentMessage 가 있으면 답장으로 보낸다. mentions 의 위치는 앞뒤 공백을 뗀 content 기준이다. */
  sendText: (
    content: string,
    parentMessage?: ChatParentMessage | null,
    mentions?: ChatMention[],
  ) => Promise<void>;
  /** parentMessage 는 첫 장에만 붙는다. */
  sendImages: (files: File[], parentMessage?: ChatParentMessage | null) => Promise<void>;
  optimisticMessages: ChatOptimisticMessage[];
  retrySend: (localId: string) => void;
  /** 방 상태 때문에 실패한 전송의 안내 문구. 표시 후 clearSendError로 비운다. */
  sendError: string | null;
  clearSendError: () => void;
  /**
   * 8.1 질문 카드를 보낸다 — 카드와 덧붙인 한마디를 STOMP 프레임 하나로 싣고, 둘의 순서는 서버가 정한다.
   * 서버가 만든 카드 메시지가 돌아오면 `sent`, 이미 올라온 문항이면 `duplicate` 로 끝난다.
   * 연결이 없거나 에코가 오지 않으면 실패한다(입력값은 호출부가 남긴다).
   */
  sendQuizCard: (quizId: number, comment: string) => Promise<QuizCardSendResult>;
};

type UseChatRoomOptions = {
  optimisticSending?: boolean;
  /**
   * 계측용 방 종류. 1:1 과 그룹은 참여 양상이 전혀 달라 반드시 나눠 봐야 하는데,
   * 이 훅은 roomId 만 받아 스스로 판정할 수 없다. 넘기지 않으면 메시지 전송을 세지 않는다 —
   * 종류를 모르는 채로 섞어 세면 두 방을 구분할 수 없어 지표가 쓸모없어진다.
   */
  roomType?: ChatRoomType;
};

/**
 * id 기준 중복 제거 후 오름차순 정렬. STOMP 수신과 REST 리줌이 겹칠 수 있다.
 * 읽음은 되돌아가지 않으므로, 읽음 전에 받은 리줌 응답이 READ 뒤에 와도 unreadCount 는 작은 쪽을 남긴다.
 */
export function mergeAscending(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return current;

  const byId = new Map<number, ChatMessage>();
  current.forEach((message) => byId.set(message.id, message));
  incoming.forEach((message) => {
    const existing = byId.get(message.id);
    if (existing && existing.unreadCount < message.unreadCount) {
      byId.set(message.id, { ...message, unreadCount: existing.unreadCount });
      return;
    }
    byId.set(message.id, message);
  });

  return [...byId.values()].sort((left, right) => left.id - right.id);
}

/**
 * READ는 읽은 사람의 직전 커서보다 큰 구간만 줄인다.
 *
 * 읽은 사람이 보낸 메시지를 뺀 모든 메시지가 대상이다 — 상대가 읽으면 내 버블이, 내가 읽으면
 * (서버가 내 READ도 방 토픽으로 돌려준다) 상대 버블이 줄어든다. 직전 커서로 구간을 자르므로
 * 같은 사람의 읽음이 두 번 빠지지 않는다.
 */
export function applyReadEvent(messages: ChatMessage[], event: ChatReadEvent): ChatMessage[] {
  return messages.map((message) =>
    message.roomId === event.roomId &&
    message.senderId !== event.memberId &&
    !isServerGeneratedMessage(message) &&
    message.id > (event.previousLastReadMessageId ?? 0) &&
    message.id <= event.lastReadMessageId &&
    message.unreadCount > 0
      ? { ...message, unreadCount: message.unreadCount - 1 }
      : message,
  );
}

/**
 * 채팅방 하나의 메시지 상태를 관리한다.
 * 내가 보낸 메시지는 낙관적으로 표시하고, 서버 브로드캐스트 에코로만 성공을 확정한다.
 */
export function useChatRoom(
  roomId: number,
  { optimisticSending = false, roomType }: UseChatRoomOptions = {},
): UseChatRoomResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [readOnEntry, setReadOnEntry] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ChatConnectionStatus>("idle");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatOptimisticMessage[]>([]);
  const appendOlder = useCallback(
    (older: ChatMessage[]) => setMessages((previous) => mergeAscending(previous, older)),
    [],
  );
  const { hasMore, loadingOlder, loadOlder, loadUntilMessage, resetOlderCursor } =
    useOlderMessages(roomId, messages[0]?.id, appendOlder);

  const socketRef = useRef<ChatSocket | null>(null);
  const latestIdRef = useRef<number>(0);
  const lastReadSentRef = useRef<number>(0);
  const pendingSendsRef = useRef<Map<string, PendingSend>>(new Map());
  /** 에코를 기다리는 질문 카드(quizId → 대기). 같은 문항은 한 번에 하나만 기다린다. */
  const pendingQuizCardsRef = useRef<Map<number, PendingQuizCard>>(new Map());
  const optimisticMessagesRef = useRef<ChatOptimisticMessage[]>([]);
  const myMemberIdRef = useRef<number | null>(null);
  const localIdSequenceRef = useRef(0);
  /** 연결이 끊긴 채 재시도를 눌러, 다시 붙으면 보낼 메시지들(localId → 포기 타이머). */
  const retryOnConnectRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  /** 소켓 이펙트를 다시 만들지 않고 최신 전송 함수를 부르기 위한 창구. */
  const flushRetryOnConnectRef = useRef<() => void>(() => undefined);

  const clearSendError = useCallback(() => setSendError(null), []);

  /**
   * 에코가 오지 않았다. 서버는 이유를 돌려주지 않으므로 방 목록을 다시 읽어 원인을 가른다.
   */
  const diagnoseSendFailure = useCallback(async () => {
    // 개방 판정은 어드민 시각 오버라이드를 타므로 서버 기간도 함께 읽는다.
    const [room, serverPeriod] = await Promise.all([
      getChatRooms()
        .then((rooms) => rooms.find((item) => item.roomId === roomId) ?? null)
        .catch(() => null),
      getSystemPeriod(),
    ]);

    const state = room ? deriveRoomState(room, undefined, serverPeriod) : null;
    if (state === "ENDED") {
      setSendError("대화가 종료되어 메시지를 보내지 못했어요.");
    } else if (state === "BEFORE_OPEN") {
      setSendError("아직 대화가 열리지 않아 메시지를 보내지 못했어요.");
    } else if (!optimisticSending) {
      setSendError("메시지를 보내지 못했어요. 잠시 후 다시 시도해주세요.");
    }
  }, [optimisticSending, roomId]);

  const updateOptimisticMessages = useCallback(
    (
      update: (messages: ChatOptimisticMessage[]) => ChatOptimisticMessage[],
    ) => {
      setOptimisticMessages((previous) => {
        const next = update(previous);
        optimisticMessagesRef.current = next;
        return next;
      });
    },
    [],
  );

  const clearPendingSend = useCallback((localId: string) => {
    const pending = pendingSendsRef.current.get(localId);
    if (!pending) return;

    clearTimeout(pending.timeoutId);
    pendingSendsRef.current.delete(localId);
  }, []);

  const markSendFailed = useCallback(
    (localId: string) => {
      const pending = pendingSendsRef.current.get(localId);
      if (pending) clearTimeout(pending.timeoutId);
      updateOptimisticMessages((previous) =>
        previous.map((message) =>
          message.localId === localId ? { ...message, status: "failed" } : message,
        ),
      );
      void diagnoseSendFailure();
    },
    [diagnoseSendFailure, updateOptimisticMessages],
  );

  /** 전송한 메시지를 에코 대기 목록에 올린다. */
  const trackPendingSend = useCallback(
    (message: ChatOptimisticMessage) => {
      clearPendingSend(message.localId);
      const timeoutId = setTimeout(() => {
        markSendFailed(message.localId);
      }, SEND_ECHO_TIMEOUT_MS);

      pendingSendsRef.current.set(message.localId, {
        localId: message.localId,
        content: message.content,
        messageType: message.messageType,
        timeoutId,
      });
    },
    [clearPendingSend, markSendFailed],
  );

  const publishOptimisticMessage = useCallback(
    (message: ChatOptimisticMessage) => {
      updateOptimisticMessages((previous) =>
        previous.map((item) =>
          item.localId === message.localId ? { ...item, status: "sending" } : item,
        ),
      );
      trackPendingSend(message);

      const published = socketRef.current?.publish(
        buildOutgoingMessage(
          message.content,
          message.messageType,
          message.parentMessage?.id ?? null,
          message.mentions,
        ),
      );
      if (!published) markSendFailed(message.localId);
    },
    [markSendFailed, trackPendingSend, updateOptimisticMessages],
  );

  const createOptimisticMessage = useCallback(
    (
      content: string,
      messageType: ChatOptimisticMessage["messageType"],
      parentMessage: ChatParentMessage | null,
      mentions: ChatMention[] = [],
    ) => {
      localIdSequenceRef.current += 1;
      return {
        localId: `${roomId}-${Date.now()}-${localIdSequenceRef.current}`,
        content,
        messageType,
        createdAt: new Date().toISOString(),
        status: "sending",
        parentMessage,
        mentions,
      } satisfies ChatOptimisticMessage;
    },
    [roomId],
  );

  const addOptimisticMessage = useCallback(
    (
      content: string,
      messageType: ChatOptimisticMessage["messageType"],
      parentMessage: ChatParentMessage | null,
      mentions: ChatMention[] = [],
    ) => {
      const message = createOptimisticMessage(content, messageType, parentMessage, mentions);

      updateOptimisticMessages((previous) => [...previous, message]);
      publishOptimisticMessage(message);
    },
    [createOptimisticMessage, publishOptimisticMessage, updateOptimisticMessages],
  );

  /** 내가 보낸 메시지가 브로드캐스트로 돌아오면 그 건의 대기를 푼다. */
  const resolvePendingSend = useCallback((incoming: ChatMessage[]) => {
    const myMemberId = myMemberIdRef.current;
    if (myMemberId === null || pendingSendsRef.current.size === 0) return;

    incoming.forEach((message) => {
      if (message.senderId !== myMemberId) return;

      const pending = [...pendingSendsRef.current.values()].find(
        (item) =>
          item.content === message.content && item.messageType === message.messageType,
      );
      if (!pending) return;

      clearPendingSend(pending.localId);
      updateOptimisticMessages((previous) =>
        previous.filter((item) => item.localId !== pending.localId),
      );
    });
  }, [clearPendingSend, updateOptimisticMessages]);

  /** 기다리던 질문 카드를 끝낸다. 기다리는 게 없으면(시간 초과 뒤 늦게 온 에코 등) 아무것도 안 한다. */
  const settleQuizCard = useCallback((quizId: number, result: QuizCardSendResult) => {
    const pending = pendingQuizCardsRef.current.get(quizId);
    if (!pending) return;
    clearTimeout(pending.timeoutId);
    pendingQuizCardsRef.current.delete(quizId);
    pending.resolve(result);
  }, []);

  /** 내가 보낸 질문 카드가 브로드캐스트로 돌아오면 그 문항의 대기를 푼다. */
  const resolvePendingQuizCards = useCallback(
    (incoming: ChatMessage[]) => {
      const myMemberId = myMemberIdRef.current;
      if (myMemberId === null || pendingQuizCardsRef.current.size === 0) return;
      incoming.forEach((message) => {
        if (message.messageType !== "QUIZ_CARD" || message.senderId !== myMemberId) return;
        const card = parseQuizCard(message.content);
        if (card) settleQuizCard(card.quizId, "sent");
      });
    },
    [settleQuizCard],
  );

  const applyIncoming = useCallback(
    (incoming: ChatMessage[]) => {
      if (incoming.length === 0) return;
      resolvePendingSend(incoming);
      resolvePendingQuizCards(incoming);
      setMessages((previous) => {
        const merged = mergeAscending(previous, incoming);
        latestIdRef.current = merged.length > 0 ? merged[merged.length - 1].id : 0;
        return merged;
      });
    },
    [resolvePendingQuizCards, resolvePendingSend],
  );

  useEffect(() => {
    myMemberIdRef.current = getMyMemberId();
  }, []);

  // 언마운트 시 남은 에코 타이머를 정리한다.
  useEffect(
    () => () => {
      pendingSendsRef.current.forEach((pending) => clearTimeout(pending.timeoutId));
      pendingSendsRef.current.clear();
      retryOnConnectRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
      retryOnConnectRef.current.clear();
      pendingQuizCardsRef.current.forEach((pending) => clearTimeout(pending.timeoutId));
      pendingQuizCardsRef.current.clear();
    },
    [],
  );

  /**
   * 재연결 직후 공백 메우기.
   * REST 커서는 과거 방향만 지원하므로, 최신 페이지부터 되짚어 내려가며
   * 마지막으로 받은 id에 도달할 때까지 모은다.
   */
  const resumeFrom = useCallback(
    async (lastSeenId: number) => {
      const collected: ChatMessage[] = [];
      let cursor: number | null | undefined = undefined;

      for (let page = 0; page < MAX_RESUME_PAGES; page += 1) {
        const result = await getChatMessages(roomId, cursor);
        collected.push(...result.messages);

        const oldestInPage = result.messages[result.messages.length - 1]?.id;
        // 이미 알고 있는 구간까지 내려왔거나 더 볼 게 없으면 멈춘다.
        if (!result.nextCursor || oldestInPage === undefined || oldestInPage <= lastSeenId) break;
        cursor = result.nextCursor;
      }

      applyIncoming(collected.filter((message) => message.id > lastSeenId));
      // 과거 메시지는 전송 에코로 처리하지 않고 병합만 한다.
      setMessages((previous) => mergeAscending(previous, collected));
    },
    [applyIncoming, roomId],
  );

  // 최초 로드
  useEffect(() => {
    if (!Number.isFinite(roomId)) {
      setLoading(false);
      setError("잘못된 채팅방이에요.");
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError(null);

    getChatMessages(roomId)
      .then(async (page) => {
        if (!active) return;
        const previousRead = page.myLastReadMessageId;
        // 첫 페이지 밖의 읽음 위치까지는 답장 원문 조회와 같은 구간 조회로 한 번만 보충한다.
        const oldest = page.messages.at(-1);
        if (previousRead !== null && oldest && previousRead < oldest.id && page.nextCursor !== null) {
          const earlier = await getChatMessagesFrom(roomId, oldest.id, previousRead).catch(() => null);
          if (!active) return;
          if (earlier) {
            page.messages.push(...earlier.messages);
            page.nextCursor = earlier.nextCursor;
          }
        }
        const ascending = [...page.messages].reverse();
        const latest = ascending.at(-1);
        setReadOnEntry(findReadDividerId(ascending, previousRead, myMemberIdRef.current));
        setMessages(ascending);
        resetOlderCursor(page.nextCursor);
        latestIdRef.current = latest?.id ?? 0;
      })
      .catch(() => {
        if (active) setError("메시지를 불러오지 못했어요.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [resetOlderCursor, roomId]);

  // 실시간 연결
  useEffect(() => {
    if (!Number.isFinite(roomId)) return undefined;

    setStatus("connecting");
    const socket = createChatSocket(roomId, {
      onMessage: (message) => applyIncoming([message]),
      onRead: (event) => {
        setMessages((previous) => applyReadEvent(previous, event));
      },
      onQuizCardRejected: (event) => {
        // 방 토픽으로 와서 남의 거부도 받는다. 내가 보낸 것만 끝낸다.
        if (event.memberId === myMemberIdRef.current) settleQuizCard(event.quizId, "duplicate");
      },
      onConnect: () => {
        setStatus("connected");
        flushRetryOnConnectRef.current();
        // 끊겨 있는 동안 쌓인 메시지를 REST로 메운다. 메시지는 DB에 영속돼 유실이 아니다.
        if (latestIdRef.current > 0) {
          void resumeFrom(latestIdRef.current).catch(() => undefined);
        }
      },
      onDisconnect: () => setStatus("disconnected"),
    });

    socketRef.current = socket;
    socket.activate();

    return () => {
      socketRef.current = null;
      void socket.deactivate();
      setStatus("idle");
    };
  }, [applyIncoming, resumeFrom, roomId, settleQuizCard]);

  const markReadThrough = useCallback(
    (messageId: number) => {
      if (!Number.isInteger(messageId) || messageId <= lastReadSentRef.current) return;

      lastReadSentRef.current = messageId;
      void markChatRoomRead(roomId, messageId).catch(() => {
        // 최신 요청 자체가 실패했을 때만 다음 가시성 검사에서 재시도할 수 있게 되돌린다.
        if (lastReadSentRef.current === messageId) lastReadSentRef.current = messageId - 1;
      });
    },
    [roomId],
  );

  const sendText = useCallback(
    async (
      content: string,
      parentMessage: ChatParentMessage | null = null,
      mentions: ChatMention[] = [],
    ) => {
      const trimmed = content.trim();
      if (!trimmed) return;

      const body = trimmed.slice(0, CHAT_TEXT_MAX_LENGTH);
      // 내용은 절대 싣지 않는다 — 길이조차 대화 내용을 추측할 단서가 된다.
      if (roomType) trackEvent("chat_message_send", { room_type: roomType, message_type: "TEXT" });

      if (optimisticSending) {
        addOptimisticMessage(body, "TEXT", parentMessage, mentions);
        return;
      }

      const message = createOptimisticMessage(body, "TEXT", parentMessage, mentions);
      trackPendingSend(message);
      const outgoing = buildOutgoingMessage(body, "TEXT", parentMessage?.id ?? null, mentions);
      if (!socketRef.current?.publish(outgoing)) {
        clearPendingSend(message.localId);
        throw new Error("연결이 끊겨 메시지를 보내지 못했어요.");
      }
    },
    [
      addOptimisticMessage,
      clearPendingSend,
      createOptimisticMessage,
      optimisticSending,
      roomType,
      trackPendingSend,
    ],
  );

  const sendQuizCard = useCallback(
    (quizId: number, comment: string) =>
      new Promise<QuizCardSendResult>((resolve, reject) => {
        // 한마디는 서버가 TEXT 와 같은 규칙(trim·1000자)으로 따로 저장한다.
        const content = comment.trim().slice(0, CHAT_TEXT_MAX_LENGTH);
        if (roomType) {
          trackEvent("chat_message_send", { room_type: roomType, message_type: "QUIZ_CARD" });
        }

        // 같은 문항을 이미 기다리는 중이면 앞 요청은 실패로 끝내고 새 요청을 기다린다.
        const previous = pendingQuizCardsRef.current.get(quizId);
        if (previous) {
          clearTimeout(previous.timeoutId);
          pendingQuizCardsRef.current.delete(quizId);
          previous.reject(new Error("질문을 다시 보냈어요."));
        }

        if (!socketRef.current?.publish({ messageType: "QUIZ_CARD", quizId, content })) {
          reject(new Error("연결이 끊겨 질문을 보내지 못했어요."));
          return;
        }

        // 서버는 검증에 걸린 전송(방 미개방·기능 꺼짐 0006·다른 셋 문항 7011)을 조용히 버린다. 에코로만 판정한다.
        const timeoutId = setTimeout(() => {
          pendingQuizCardsRef.current.delete(quizId);
          reject(new Error("질문을 보내지 못했어요. 잠시 후 다시 시도해주세요."));
        }, SEND_ECHO_TIMEOUT_MS);
        pendingQuizCardsRef.current.set(quizId, { resolve, reject, timeoutId });
      }),
    [roomType],
  );

  const sendImages = useCallback(
    async (files: File[], parentMessage: ChatParentMessage | null = null) => {
      if (files.length === 0) return;

      setSending(true);
      try {
        // 업로드 URL 발급 → S3 직접 PUT → objectKey만 STOMP로 전송.
        const objectKeys = await uploadChatImages(roomId, files);
        objectKeys.forEach((objectKey, index) => {
          if (roomType) {
            trackEvent("chat_message_send", { room_type: roomType, message_type: "IMAGE" });
          }
          const parent = index === 0 ? parentMessage : null;
          if (optimisticSending) {
            addOptimisticMessage(objectKey, "IMAGE", parent);
            return;
          }

          const message = createOptimisticMessage(objectKey, "IMAGE", parent);
          trackPendingSend(message);
          if (
            !socketRef.current?.publish(buildOutgoingMessage(objectKey, "IMAGE", parent?.id ?? null))
          ) {
            clearPendingSend(message.localId);
          }
        });
      } finally {
        setSending(false);
      }
    },
    [
      addOptimisticMessage,
      clearPendingSend,
      createOptimisticMessage,
      optimisticSending,
      roomId,
      trackPendingSend,
    ],
  );

  const reconnectNow = useCallback(() => socketRef.current?.reconnectNow(), []);
  useReconnectOnResume(reconnectNow);

  // 다시 붙으면 기다리던 재시도를 보낸다. 그 사이 화면에서 사라진 메시지는 넘긴다.
  flushRetryOnConnectRef.current = () => {
    const waiting = [...retryOnConnectRef.current.entries()];
    retryOnConnectRef.current.clear();
    waiting.forEach(([localId, timeoutId]) => {
      clearTimeout(timeoutId);
      const message = optimisticMessagesRef.current.find((item) => item.localId === localId);
      if (message) publishOptimisticMessage(message);
    });
  };

  /**
   * 실패한 메시지를 다시 보낸다.
   *
   * 연결이 끊겨 있으면 지금 보내 봐야 또 실패한다. "보내는 중"으로 두고 연결부터 다시 붙인 뒤,
   * 붙는 순간 보낸다 — 끊긴 채 몇 번을 눌러도 아무 일도 일어나지 않던 문제를 막는다.
   */
  const retrySend = useCallback(
    (localId: string) => {
      const message = optimisticMessagesRef.current.find((item) => item.localId === localId);
      if (!message || message.status !== "failed") return;

      if (socketRef.current?.isConnected()) {
        publishOptimisticMessage(message);
        return;
      }

      updateOptimisticMessages((previous) =>
        previous.map((item) => (item.localId === localId ? { ...item, status: "sending" } : item)),
      );
      const previousTimeout = retryOnConnectRef.current.get(localId);
      if (previousTimeout) clearTimeout(previousTimeout);
      retryOnConnectRef.current.set(
        localId,
        setTimeout(() => {
          retryOnConnectRef.current.delete(localId);
          markSendFailed(localId);
        }, RETRY_RECONNECT_TIMEOUT_MS),
      );
      reconnectNow();
    },
    [markSendFailed, publishOptimisticMessage, reconnectNow, updateOptimisticMessages],
  );

  return {
    messages,
    loading,
    error,
    hasMore,
    loadingOlder,
    loadOlder,
    loadUntilMessage,
    markReadThrough,
    readOnEntry,
    status,
    sending,
    sendText,
    sendImages,
    optimisticMessages,
    retrySend,
    sendError,
    clearSendError,
    sendQuizCard,
  };
}
