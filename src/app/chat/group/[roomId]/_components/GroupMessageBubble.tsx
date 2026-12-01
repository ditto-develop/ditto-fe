"use client";

import styled from "styled-components";
import { ChatImage } from "@/app/chat/_components/ChatImage";
import { ChatMessageText } from "@/app/chat/_components/ChatMessageText";
import { ChatReplyQuote } from "@/app/chat/_components/ChatReplyQuote";
import { SwipeReplyIcon, swipeableRow } from "@/app/chat/_components/swipeReply";
import type { ReplyQuote } from "@/app/chat/_components/ChatReplyQuote";
import {
  highlightedBubbleOutline,
  imageReplyWidth,
  messageHighlight,
} from "@/app/chat/_components/messageHighlight";
import type { ChatMessage } from "@/features/chat";
import { useLongPress } from "@/shared/hooks/useLongPress";
import { useSwipeLeftAction } from "@/shared/hooks/useSwipeLeftAction";
import { parseQuizCard } from "@/features/chat/lib/quizMessage";
import { ChatQuizCardView } from "@/features/records/ui/ChatQuizCardView";

interface GroupMessageBubbleProps {
  message: ChatMessage;
  isMine: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  /** 방 목록의 counterpartMemberIds로 따로 조회한 보낸 사람. 못 찾으면 대체 표시한다. */
  senderNickname: string;
  senderAvatarUrl: string | null;
  onImageClick?: (imageUrl: string) => void;
  /** 보낸 사람 아바타를 누르면 그 사람 프로필을 연다. 보낸 사람을 못 찾으면 비운다. */
  onAvatarClick?: () => void;
  /**
   * 질문 카드에 붙일 문항 번호·내 선택지. 카드에는 없어 방 답변을 읽었을 때만 안다 —
   * 서버 그룹 카드는 보낸 사람 것까지 아무의 선택도 싣지 않는다.
   */
  quizOrder?: number | null;
  quizMyChoiceId?: number | null;
  /** 답장이면 말풍선 맨 위에 그릴 인용. */
  quote?: ReplyQuote | null;
  /** 길게 누르면 메뉴를 연다. 메뉴를 열 수 없는 메시지는 비운다. */
  onLongPress?: () => void;
  /** 왼쪽으로 밀어 놓으면 답장한다. 답장할 수 없는 메시지는 비운다. */
  onSwipeReply?: () => void;
  /** 인용을 눌러 건너뛰어 온 원문이면 잠깐 칠한다. */
  isHighlighted?: boolean;
}

function formatTime(date: string): string {
  // BE는 `yyyy-MM-dd HH:mm:ss`로 내려준다. Safari에서 파싱되도록 T로 바꾼다.
  const d = new Date(date.includes("T") ? date : date.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function GroupMessageBubble({
  message,
  isMine,
  isFirstInGroup,
  senderNickname,
  senderAvatarUrl,
  onImageClick,
  onAvatarClick,
  quizOrder = null,
  quizMyChoiceId = null,
  quote = null,
  onLongPress,
  onSwipeReply,
  isHighlighted = false,
}: GroupMessageBubbleProps) {
  const longPressHandlers = useLongPress(onLongPress);
  const swipe = useSwipeLeftAction(onSwipeReply);
  const rowProps = {
    "data-chat-message-id": message.id,
    "data-highlighted": isHighlighted || undefined,
    ...swipe.bind,
  };
  // IMAGE는 content가 S3 key라 그대로 그리면 안 된다. 표시는 항상 imageUrl을 쓴다.
  const messageBody =
    message.messageType === "IMAGE" ? (
      <ImageButton
        type="button"
        onClick={() => message.imageUrl && onImageClick?.(message.imageUrl)}
        disabled={!message.imageUrl}
      >
        {message.imageUrl ? (
          <ChatImage key={message.imageUrl} src={message.imageUrl} alt="보낸 이미지" />
        ) : (
          <ImageFallback>이미지를 불러오지 못했어요</ImageFallback>
        )}
      </ImageButton>
    ) : (
      <BubbleText><ChatMessageText content={message.content} /></BubbleText>
    );
  const body = (
    <>
      {quote && <ChatReplyQuote {...quote} />}
      {messageBody}
    </>
  );
  const isImageReply = message.messageType === "IMAGE" && quote !== null;

  /*
   * 8.1 질문 카드(QUIZ_CARD) — 문항 + 인원 칩 + 힌트 질문 한 줄(Figma 그룹 카드 3273:37755 · 3273:37774).
   * content 는 서버가 만든 카드 JSON 이고, 덧붙인 한마디는 바로 뒤 TEXT 메시지로 따로 온다.
   * 방 답변을 읽었는지와 상관없이 그린다. 읽지 못하면 원문 JSON 을 보이지 않게 통째로 건너뛴다.
   */
  const quiz = message.messageType === "QUIZ_CARD" ? parseQuizCard(message.content) : null;
  if (message.messageType === "QUIZ_CARD" && !quiz) return null;
  const quizCard = quiz ? (
    <ChatQuizCardView
      card={quiz}
      sentByMe={isMine}
      partnerName={senderNickname}
      order={quizOrder}
      myChoiceId={quizMyChoiceId}
    />
  ) : null;

  if (isMine) {
    if (quizCard) {
      return (
        <SentRow {...rowProps}>
          <SentMeta>
            {message.unreadCount > 0 && (
              <TimeLabel aria-label={`안 읽은 사람 ${message.unreadCount}명`}>
                {message.unreadCount}
              </TimeLabel>
            )}
            <TimeLabel>{formatTime(message.createdAt)}</TimeLabel>
          </SentMeta>
          <QuizStack $align="end" data-cy="chat-bubble" {...longPressHandlers}>
            {quizCard}
          </QuizStack>
          <SwipeReplyIcon offset={swipe.offset} />
        </SentRow>
      );
    }

    return (
      <SentRow {...rowProps}>
        {(
          <SentMeta>
            {message.unreadCount > 0 && (
              <TimeLabel aria-label={`안 읽은 사람 ${message.unreadCount}명`}>
                {message.unreadCount}
              </TimeLabel>
            )}
            <TimeLabel>{formatTime(message.createdAt)}</TimeLabel>
          </SentMeta>
        )}
        <SentBubble
          $isFirstInGroup={isFirstInGroup}
          $isImageReply={isImageReply}
          data-cy="chat-bubble"
          {...longPressHandlers}
        >
          {body}
        </SentBubble>
        <SwipeReplyIcon offset={swipe.offset} />
      </SentRow>
    );
  }

  return (
    <ReceivedRow $isFirstInGroup={isFirstInGroup} {...rowProps}>
      {isFirstInGroup ? (
        <AvatarSlot
          type="button"
          onClick={onAvatarClick}
          disabled={!onAvatarClick}
          aria-label={`${senderNickname} 프로필 보기`}
        >
          <Avatar src={senderAvatarUrl ?? "/assets/avatar/f1.webp"} alt="" />
        </AvatarSlot>
      ) : (
        <AvatarPlaceholder />
      )}
      <ReceivedContainer>
        {isFirstInGroup && <NicknameLabel>{senderNickname}</NicknameLabel>}
        <ReceivedBubbleRow>
          {quizCard ? (
            <QuizStack $align="start" data-cy="chat-bubble" {...longPressHandlers}>
              {quizCard}
            </QuizStack>
          ) : (
            <ReceivedBubble
              $isFirstInGroup={isFirstInGroup}
              $isImageReply={isImageReply}
              data-cy="chat-bubble"
              {...longPressHandlers}
            >
              {body}
            </ReceivedBubble>
          )}
          {(
            <ReceivedMeta>
              {message.unreadCount > 0 && <TimeLabel aria-label={`안 읽은 사람 ${message.unreadCount}명`}>{message.unreadCount}</TimeLabel>}
              <TimeLabel>{formatTime(message.createdAt)}</TimeLabel>
            </ReceivedMeta>
          )}
        </ReceivedBubbleRow>
      </ReceivedContainer>
      <SwipeReplyIcon offset={swipe.offset} />
    </ReceivedRow>
  );
}

/* 문항 카드 + 덧붙인 한마디. 둘 사이 10px(Figma 3256:38421). */
const QuizStack = styled.div<{ $align: "start" | "end" }>`
  display: flex;
  flex-direction: column;
  align-items: ${({ $align }) => ($align === "end" ? "flex-end" : "flex-start")};
  gap: var(--spacing-10px);
  min-width: 0;
  max-width: var(--space-64);
`;

const SentRow = styled.div`
  ${messageHighlight}
  ${swipeableRow}
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 2px;
  width: 100%;
`;

const ReceivedRow = styled.div<{ $isFirstInGroup: boolean }>`
  ${messageHighlight}
  ${swipeableRow}
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 2px;
`;

const AvatarSlot = styled.button`
  width: 40px;
  flex-shrink: 0;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`;

const AvatarPlaceholder = styled.div`
  width: 40px;
  flex-shrink: 0;
`;

const Avatar = styled.img`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--color-semantic-line-normal-alternative);
  background-color: var(--color-semantic-background-normal-alternative);
`;

const ReceivedContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-width: 0;
`;

const NicknameLabel = styled.span`
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 600;
  line-height: 1.429;
  color: var(--color-semantic-label-alternative);
`;

const ReceivedBubbleRow = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 8px;
`;

type BubbleStyleProps = { $isFirstInGroup: boolean; $isImageReply: boolean };

const SentBubble = styled.div<BubbleStyleProps>`
  max-width: 240px;
  background-color: var(--color-semantic-fill-strong);
  border-radius: ${({ $isFirstInGroup }) =>
    $isFirstInGroup ? "12px 0 12px 12px" : "12px"};
  padding: 8px;
  ${imageReplyWidth}
  word-break: break-word;
  ${highlightedBubbleOutline}
`;

const ReceivedBubble = styled.div<BubbleStyleProps>`
  max-width: 255px;
  background-color: var(--color-semantic-static-white);
  border-radius: ${({ $isFirstInGroup }) =>
    $isFirstInGroup ? "0 12px 12px 12px" : "12px"};
  padding: 8px;
  ${imageReplyWidth}
  word-break: break-word;
  ${highlightedBubbleOutline}
`;

const BubbleText = styled.p`
  white-space: pre-wrap;
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: 500;
  line-height: 1.6;
  letter-spacing: 0.144px;
  color: var(--color-semantic-label-normal);
  margin: 0;
`;

const SentMeta = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-end;
  gap: 0;
  flex-shrink: 0;
`;

const ReceivedMeta = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 0;
  flex-shrink: 0;
`;

const ImageButton = styled.button`
  display: block;
  padding: 0;
  border: none;
  background: none;
  cursor: ${({ disabled }) => (disabled ? "default" : "zoom-in")};
  line-height: 0;
`;


// 로드된 ChatImage와 같은 칸 크기여야 전송 완료 시 버블이 튀지 않는다.
const ImageFallback = styled.span`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 200px;
  height: 200px;
  border-radius: 12px;
  background-color: var(--color-semantic-fill-normal);
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-label-2-font-size);
  color: var(--color-semantic-label-alternative);
`;

const TimeLabel = styled.span`
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-caption-2-font-size);
  font-weight: 500;
  line-height: 1.273;
  letter-spacing: 0.342px;
  color: var(--color-semantic-label-alternative);
  white-space: nowrap;
`;
