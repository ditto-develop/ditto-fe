"use client";

import React, { useCallback, useEffect, useRef } from "react";
import styled from "styled-components";

import { isRoomEndedSystemMessage } from "@/features/chat";
import type { ChatMessage, ChatOptimisticMessage } from "@/features/chat";
import { renderChatSafetyWarnings } from "@/app/chat/_components/ChatSafetyWarning";
import {
  isPinnedToBottom,
  scrollListToBottom,
  useStayAtBottom,
} from "@/features/chat/hooks/useStayAtBottom";
import { useJumpToMessage } from "@/features/chat/hooks/useJumpToMessage";
import { useKeepScrollOnPrepend } from "@/features/chat/hooks/useKeepScrollOnPrepend";
import { useVisibleMessageRead } from "@/features/chat/hooks/useVisibleMessageRead";
import {
  getReplyHeader,
  getReplyPreviewText,
  getReplyThumbnailUrl,
} from "@/features/chat/lib/chatReply";
import { MessageBubble } from "./MessageBubble";
import { RoomNoticeCard } from "./RoomNoticeCard";

interface MessageListProps {
  messages: ChatMessage[];
  optimisticMessages?: ChatOptimisticMessage[];
  myUserId: number | null;
  partnerAvatarUrl: string | null;
  partnerNickname: string;
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onVisibleMessage: (messageId: number) => void;
  /** 연결이 끊겼을 때 상단에 띄우는 안내. */
  notice?: string | null;
  onImageClick?: (imageUrl: string) => void;
  onPartnerClick?: () => void;
  onRetrySend?: (localId: string) => void;
  /** 질문 카드의 문항 번호(방 답변을 읽었을 때만). 8.1. */
  quizOrderOf?: (quizId: number) => number | null;
  /** 말풍선 길게 누르기(답장·복사 메뉴). 메뉴를 열 수 없는 메시지면 undefined. */
  longPressHandlerOf?: (message: ChatMessage) => (() => void) | undefined;
  /** 답장 원문이 나올 때까지 과거를 붙인다. */
  onLoadUntilMessage: (messageId: number) => Promise<boolean>;
  onQuoteNotFound: () => void;
}

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** BE는 `yyyy-MM-dd HH:mm:ss`로 내려준다. Safari 파싱을 위해 T로 바꾼다. */
function toDate(value: string): Date {
  return new Date(value.includes("T") ? value : value.replace(" ", "T"));
}

function formatDateLabel(date: Date): string {
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${DAYS[date.getDay()]}요일`;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * 경고 배너는 사용자가 직접 쓴 글에만 적용한다(IMAGE의 objectKey, 퀴즈 메시지의 JSON 은 대상이 아니다).
 * 질문 카드에 덧붙인 한마디는 서버가 따로 TEXT 로 저장하므로 여기서 같이 걸린다.
 */
function isTextMessage(message: ChatMessage | ChatOptimisticMessage): boolean {
  return message.messageType === "TEXT";
}

/** 말풍선 묶음을 끊는 메시지 — 가운데 안내(SYSTEM)와 첫 대화 힌트(QUIZ_HINT). */
function isCenteredMessage(message: ChatMessage | ChatOptimisticMessage): boolean {
  return message.messageType === "SYSTEM" || message.messageType === "QUIZ_HINT";
}

function isOptimisticMessage(
  message: ChatMessage | ChatOptimisticMessage,
): message is ChatOptimisticMessage {
  return "localId" in message;
}

function messageKey(message: ChatMessage | ChatOptimisticMessage): string {
  return isOptimisticMessage(message) ? message.localId : String(message.id);
}

function senderKey(message: ChatMessage | ChatOptimisticMessage): string {
  return isOptimisticMessage(message) ? "optimistic-mine" : String(message.senderId);
}

export function MessageList({
  messages,
  optimisticMessages = [],
  myUserId,
  partnerAvatarUrl,
  partnerNickname,
  hasMore,
  loadingOlder,
  onLoadOlder,
  onVisibleMessage,
  notice,
  onImageClick,
  onPartnerClick,
  onRetrySend,
  quizOrderOf,
  longPressHandlerOf,
  onLoadUntilMessage,
  onQuoteNotFound,
}: MessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const isInitialLoad = useRef(true);
  const wasPinnedToBottom = useRef(true);
  // 키보드가 열리고 닫혀 목록 높이가 바뀌어도 바닥에 붙어 있게 한다(위로 읽는 중이면 건드리지 않는다).
  useStayAtBottom(listRef);

  const renderedLatestKey = useRef<string | null>(null);
  // 위로 스크롤로 과거를 붙이면 스크롤 위치를 보정해야 하므로 자동 스크롤을 한 번 건너뛴다.
  const skipNextAutoScroll = useRef(false);

  /**
   * 사용자가 실제로 목록을 만졌는가.
   *
   * 과거 페이지를 부르는 조건이 `scrollTop <= 60` 뿐이라, **바닥으로 맞추는 프로그램 스크롤도
   * scroll 이벤트를 낸다**는 점이 문제였다. 방이 짧아 바닥에서의 `scrollTop` 이 이미 60 이하면
   * (내용이 화면에 다 들어오면 0이다) 들어가자마자 "사용자가 위로 올렸다"로 오해해 과거를
   * 붙였고, 뒤이어 위치 보정이 돌면서 방금 맞춘 바닥 대신 **이전 페이지의 첫 메시지**로
   * 화면이 튀었다. "들어가면 내가 연달아 보낸 것 중 가장 오래된 메시지가 떠 있다"의 정체다.
   *
   * 손가락·휠·키보드가 닿기 전에는 과거를 부르지 않는다. 시간(setTimeout)으로 재면 기기
   * 성능에 따라 갈리지만, 입력 이벤트는 갈리지 않는다.
   */
  const userHasScrolled = useRef(false);

  const { beginPrepend, isPending: isPrependPending } = useKeepScrollOnPrepend(
    listRef,
    messages[0]?.id ?? null,
    loadingOlder,
  );

  const { highlightedMessageId, jumpToMessage } = useJumpToMessage(listRef, {
    isLoaded: (messageId) => messages.some((message) => message.id === messageId),
    loadUntilMessage: onLoadUntilMessage,
    beginPrepend,
    onNotFound: onQuoteNotFound,
  });

  useEffect(() => {
    const latest: ChatMessage | ChatOptimisticMessage | undefined =
      optimisticMessages.length > 0
        ? optimisticMessages[optimisticMessages.length - 1]
        : messages[messages.length - 1];
    if (!latest) return;

    const latestKey = messageKey(latest);
    if (renderedLatestKey.current === latestKey) {
      /*
       * 과거를 붙여도 **마지막 메시지는 그대로**라 여기서 끝난다. 예전에는 이때 플래그를
       * 비우지 않아, "위로 올려 과거 읽기" 한 번이 플래그를 세운 채 남았다. 그 뒤 새 메시지가
       * 오거나 내가 하나 보내면 그제서야 아래 보정 분기가 열리면서, 바닥으로 가야 할 화면이
       * **그때 잰 옛 높이**로 튀었다 — 들락날락하다 보면 가끔 위로 튀던 것의 정체다.
       * 그룹 목록은 처음부터 여기서 비우고 있었다. 동작을 맞춘다.
       */
      skipNextAutoScroll.current = false;
      return;
    }
    renderedLatestKey.current = latestKey;

    if (skipNextAutoScroll.current) {
      // 위로 올려 과거를 읽는 중이면 바닥으로 끌어내리지 않는다. 위치 보정은
      // useKeepScrollOnPrepend 가 맡는다(그룹 목록과 같은 처리).
      skipNextAutoScroll.current = false;
      return;
    }

    const sentByMe =
      isOptimisticMessage(latest) ||
      (myUserId !== null && latest.senderId === myUserId);
    if (!isInitialLoad.current && !wasPinnedToBottom.current && !sentByMe) return;

    const behavior: ScrollBehavior = isInitialLoad.current ? "instant" : "smooth";
    isInitialLoad.current = false;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const list = listRef.current;
        if (list) scrollListToBottom(list, behavior);
      });
    });
  }, [messages, myUserId, optimisticMessages]);

  // 최초 바닥 정렬이 예약된 뒤 가시성 검사를 붙여, 화면이 이동하기 전 ID를 먼저 보내지 않는다.
  useVisibleMessageRead(
    listRef,
    messages.map((message) => message.id).join(","),
    onVisibleMessage,
  );

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    wasPinnedToBottom.current = isPinnedToBottom(el);
    if (!hasMore || loadingOlder || isPrependPending()) return;
    if (!userHasScrolled.current) return;
    if (el.scrollTop > 60) return;

    skipNextAutoScroll.current = true;
    beginPrepend();
    onLoadOlder();
  }, [beginPrepend, hasMore, isPrependPending, loadingOlder, onLoadOlder]);

  // 목록을 직접 만진 순간부터 과거 로드를 연다. 프로그램 스크롤은 이 이벤트를 내지 않는다.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;

    const markUserScroll = () => {
      userHasScrolled.current = true;
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    events.forEach((type) => el.addEventListener(type, markUserScroll, { passive: true }));

    return () => {
      events.forEach((type) => el.removeEventListener(type, markUserScroll));
    };
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;
    el.addEventListener("scroll", handleScroll);
    return () => el.removeEventListener("scroll", handleScroll);
  }, [handleScroll]);

  const renderMessages = () => {
    const items: React.ReactNode[] = [];
    let prevDate: Date | null = null;
    const displayMessages: (ChatMessage | ChatOptimisticMessage)[] = [
      ...messages,
      ...optimisticMessages,
    ];

    displayMessages.forEach((message, index) => {
      const messageDate = toDate(message.createdAt);
      const key = messageKey(message);

      if (!prevDate || !isSameDay(prevDate, messageDate)) {
        items.push(
          <DateSeparator key={`date-${key}`}>
            <DateChip>{formatDateLabel(messageDate)}</DateChip>
          </DateSeparator>,
        );
        prevDate = messageDate;
      }

      const previous = index > 0 ? displayMessages[index - 1] : null;
      const next = displayMessages[index + 1] ?? null;
      const isSystem = isCenteredMessage(message);

      const isFirstInGroup =
        isSystem ||
        !previous ||
        senderKey(previous) !== senderKey(message) ||
        isCenteredMessage(previous) ||
        !isSameDay(toDate(previous.createdAt), messageDate);

      const isLastInGroup =
        isSystem ||
        !next ||
        senderKey(next) !== senderKey(message) ||
        isCenteredMessage(next) ||
        !isSameDay(toDate(next.createdAt), messageDate);

      const parent = message.parentMessage;

      items.push(
        <MessageBubble
          key={key}
          message={message}
          isMine={
            isOptimisticMessage(message) ||
            (myUserId !== null && message.senderId === myUserId)
          }
          isFirstInGroup={isFirstInGroup}
          isLastInGroup={isLastInGroup}
          partnerAvatarUrl={partnerAvatarUrl}
          partnerNickname={partnerNickname}
          onImageClick={onImageClick}
          onPartnerClick={onPartnerClick}
          quizOrderOf={quizOrderOf}
          onRetry={
            isOptimisticMessage(message) ? () => onRetrySend?.(message.localId) : undefined
          }
          quote={
            parent
              ? {
                  header: getReplyHeader(parent.senderId, myUserId, partnerNickname),
                  preview: getReplyPreviewText(parent),
                  thumbnailUrl: getReplyThumbnailUrl(parent),
                  onClick: () => jumpToMessage(parent.id),
                }
              : null
          }
          onLongPress={isOptimisticMessage(message) ? undefined : longPressHandlerOf?.(message)}
          isHighlighted={!isOptimisticMessage(message) && message.id === highlightedMessageId}
        />,
      );

      if (isTextMessage(message)) {
        items.push(...renderChatSafetyWarnings(message.content, key));
      }
    });

    return items;
  };

  const hasRoomEndedSystemMessage = messages.some(isRoomEndedSystemMessage);

  return (
    <ListContainer ref={listRef} data-cy="message-list">
      <WarningText>
        안전한 만남을 위해 가급적 ditto 에서 대화를 나눠주세요.{"\n"}
        불건전한 행위 발견 시 신고해 주세요.
      </WarningText>
      {loadingOlder && <LoadingOlder>이전 메시지를 불러오는 중...</LoadingOlder>}
      {renderMessages()}
      {notice && !hasRoomEndedSystemMessage && <RoomNoticeCard>{notice}</RoomNoticeCard>}
      <div />
    </ListContainer>
  );
}

const ListContainer = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 16px 16px 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background-color: var(--color-semantic-background-normal-normal);
`;

const WarningText = styled.p`
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-label-2-font-size);
  font-weight: 500;
  line-height: 1.385;
  letter-spacing: 0.252px;
  color: var(--color-semantic-label-alternative);
  text-align: center;
  white-space: pre-line;
  margin: 4px 0 8px;
`;

const LoadingOlder = styled.p`
  margin: 0;
  text-align: center;
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-label-2-font-size);
  color: var(--color-semantic-label-alternative);
`;

const DateSeparator = styled.div`
  display: flex;
  justify-content: center;
  margin: 4px 0;
`;

const DateChip = styled.div`
  background: var(--color-semantic-fill-normal);
  padding: 4px 8px;
  border-radius: 8px;
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-label-2-font-size);
  font-weight: 500;
  line-height: 1.385;
  color: var(--color-semantic-label-alternative);
`;
