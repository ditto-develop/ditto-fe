"use client";

import { useCallback, useEffect, useState } from "react";

import { useToast } from "@/context/ToastContext";
import { getMessageActions, toParentMessage, toReplyPreview } from "@/features/chat/lib/chatReply";
import type { ChatMessageAction, ReplyBarState } from "@/features/chat/lib/chatReply";
import type { ChatMention, ChatMessage, ChatParentMessage } from "@/features/chat/model/types";
import { copyText } from "@/shared/lib/copyText";

/** 말풍선 하나에 거는 동작. 해당 동작을 할 수 없으면 그 키가 undefined 다. */
export type MessageGestures = {
  onLongPress: (() => void) | undefined;
  onSwipeReply: (() => void) | undefined;
};

type UseMessageActionsOptions = {
  /** false 가 되면(방 종료·이탈·개방 전) 붙어 있던 답장과 열린 메뉴를 비운다. */
  canSendMessage: boolean;
  myUserId: number | null;
  nicknameOf: (senderId: number) => string;
  sendText: (
    content: string,
    parentMessage: ChatParentMessage | null,
    mentions: ChatMention[],
  ) => Promise<void>;
  sendImages: (files: File[], parentMessage: ChatParentMessage | null) => Promise<void>;
};

type UseMessageActionsResult = {
  replyBar: ReplyBarState | null;
  /** 답장 대상이 있으면 그 원문을 실어 보낸다. 보낸 뒤 대상이 그대로면 뗀다. */
  sendText: (content: string, mentions: ChatMention[]) => Promise<void>;
  sendImages: (files: File[]) => Promise<void>;
  isMenuOpen: boolean;
  menuActions: ChatMessageAction[];
  /** 메뉴에 띄울 게 없으면 길게 누르기를, 답장할 수 없으면 밀기를 걸지 않는다. */
  gesturesOf: (message: ChatMessage) => MessageGestures;
  closeMenu: () => void;
  selectAction: (action: ChatMessageAction) => void;
};

/** 말풍선 길게 누르기 메뉴(답장·복사)와 답장 대상. 1:1·그룹 방이 같이 쓴다. */
export function useMessageActions({
  canSendMessage,
  myUserId,
  nicknameOf,
  sendText,
  sendImages,
}: UseMessageActionsOptions): UseMessageActionsResult {
  const { showToast } = useToast();
  const [storedReplyTarget, setStoredReplyTarget] = useState<ChatParentMessage | null>(null);
  const [pressedMessage, setPressedMessage] = useState<ChatMessage | null>(null);

  useEffect(() => {
    if (canSendMessage) return;
    setStoredReplyTarget(null);
    setPressedMessage(null);
  }, [canSendMessage]);

  // 바뀐 렌더에서 effect 가 비우기 전까지도 보이지 않게 한다.
  const replyTarget = canSendMessage ? storedReplyTarget : null;
  const menuActions = pressedMessage ? getMessageActions(pressedMessage, canSendMessage) : [];

  const clearReply = useCallback(() => setStoredReplyTarget(null), []);
  const closeMenu = useCallback(() => setPressedMessage(null), []);

  /** 보낸 그 대상일 때만 뗀다. 사진을 올리는 사이 같은 원문에 다시 답장을 걸었으면 남긴다. */
  const clearReplyIfSame = useCallback((sentTarget: ChatParentMessage | null) => {
    if (sentTarget === null) return;
    setStoredReplyTarget((current) => (current === sentTarget ? null : current));
  }, []);

  const sendTextWithReply = useCallback(
    async (content: string, mentions: ChatMention[]) => {
      await sendText(content, replyTarget, mentions);
      clearReplyIfSame(replyTarget);
    },
    [clearReplyIfSame, replyTarget, sendText],
  );

  const sendImagesWithReply = useCallback(
    async (files: File[]) => {
      await sendImages(files, replyTarget);
      clearReplyIfSame(replyTarget);
    },
    [clearReplyIfSame, replyTarget, sendImages],
  );

  const gesturesOf = useCallback(
    (message: ChatMessage): MessageGestures => {
      const actions = getMessageActions(message, canSendMessage);
      return {
        onLongPress: actions.length === 0 ? undefined : () => setPressedMessage(message),
        onSwipeReply: actions.includes("reply")
          ? () => setStoredReplyTarget(toParentMessage(message))
          : undefined,
      };
    },
    [canSendMessage],
  );

  const copyMessage = useCallback(
    async (content: string) => {
      const copied = await copyText(content);
      if (copied) showToast("복사했어요.", "default");
      else showToast("복사하지 못했어요.", "error");
    },
    [showToast],
  );

  const selectAction = useCallback(
    (action: ChatMessageAction) => {
      const message = pressedMessage;
      setPressedMessage(null);
      if (!message) return;

      if (action === "reply") {
        setStoredReplyTarget(toParentMessage(message));
        return;
      }
      if (action === "copy") {
        void copyMessage(message.content);
      }
    },
    [copyMessage, pressedMessage],
  );

  return {
    replyBar: replyTarget
      ? {
          messageId: replyTarget.id,
          ...toReplyPreview(replyTarget, myUserId, nicknameOf(replyTarget.senderId)),
          onClose: clearReply,
        }
      : null,
    sendText: sendTextWithReply,
    sendImages: sendImagesWithReply,
    isMenuOpen: menuActions.length > 0,
    menuActions,
    gesturesOf,
    closeMenu,
    selectAction,
  };
}
