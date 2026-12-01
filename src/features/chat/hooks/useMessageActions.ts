"use client";

import { useCallback, useState } from "react";

import { useToast } from "@/context/ToastContext";
import { getMessageActions, toParentMessage, toReplyPreview } from "@/features/chat/lib/chatReply";
import type { ChatMessageAction, ChatReplyPreview } from "@/features/chat/lib/chatReply";
import type { ChatMessage, ChatParentMessage } from "@/features/chat/model/types";
import { copyText } from "@/shared/lib/copyText";

/** 입력창 위 답장 바에 그릴 원문. 바뀔 때마다 입력창에 포커스를 주려고 id 를 함께 둔다. */
export type ReplyBarState = ChatReplyPreview & { messageId: number };

type UseMessageActionsOptions = {
  /**
   * 지금 메시지를 보낼 수 있는가. 아니면(방 종료·이탈·개방 전) 메뉴에서 답장이 빠지고,
   * 붙어 있던 답장 대상도 보이지 않으며 메뉴에 남는 게 없으면 메뉴도 닫힌다.
   */
  canReply: boolean;
  myUserId: number | null;
  nicknameOf: (senderId: number) => string;
  sendText: (content: string, parentMessage: ChatParentMessage | null) => Promise<void>;
  sendImages: (files: File[], parentMessage: ChatParentMessage | null) => Promise<void>;
};

type UseMessageActionsResult = {
  replyBar: ReplyBarState | null;
  clearReply: () => void;
  /** 답장 대상이 있으면 그 원문을 실어 보낸다. 보낸 뒤 대상이 그대로면 뗀다. */
  sendText: (content: string) => Promise<void>;
  sendImages: (files: File[]) => Promise<void>;
  /** 길게 누른 메시지. 메뉴가 닫혀 있으면 null. */
  longPressedMessage: ChatMessage | null;
  menuActions: ChatMessageAction[];
  /** 메뉴에 띄울 게 없는 메시지면 undefined 라 길게 누르기를 걸지 않는다. */
  longPressHandlerOf: (message: ChatMessage) => (() => void) | undefined;
  closeMenu: () => void;
  selectAction: (action: ChatMessageAction) => void;
};

/** 말풍선 길게 누르기 메뉴(답장·복사)와 답장 대상. 1:1·그룹 방이 같이 쓴다. */
export function useMessageActions({
  canReply,
  myUserId,
  nicknameOf,
  sendText,
  sendImages,
}: UseMessageActionsOptions): UseMessageActionsResult {
  const { showToast } = useToast();
  const [storedReplyTarget, setStoredReplyTarget] = useState<ChatParentMessage | null>(null);
  const [pressedMessage, setPressedMessage] = useState<ChatMessage | null>(null);

  const replyTarget = canReply ? storedReplyTarget : null;
  const pressedActions = pressedMessage ? getMessageActions(pressedMessage, canReply) : [];
  const longPressedMessage = pressedActions.length > 0 ? pressedMessage : null;

  const clearReply = useCallback(() => setStoredReplyTarget(null), []);
  const closeMenu = useCallback(() => setPressedMessage(null), []);

  const clearReplyIf = useCallback((messageId: number | undefined) => {
    if (messageId === undefined) return;
    setStoredReplyTarget((current) => (current?.id === messageId ? null : current));
  }, []);

  const sendTextWithReply = useCallback(
    async (content: string) => {
      await sendText(content, replyTarget);
      clearReplyIf(replyTarget?.id);
    },
    [clearReplyIf, replyTarget, sendText],
  );

  const sendImagesWithReply = useCallback(
    async (files: File[]) => {
      await sendImages(files, replyTarget);
      clearReplyIf(replyTarget?.id);
    },
    [clearReplyIf, replyTarget, sendImages],
  );

  const longPressHandlerOf = useCallback(
    (message: ChatMessage) =>
      getMessageActions(message, canReply).length === 0
        ? undefined
        : () => setPressedMessage(message),
    [canReply],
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
      const message = longPressedMessage;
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
    [copyMessage, longPressedMessage],
  );

  return {
    replyBar: replyTarget
      ? {
          messageId: replyTarget.id,
          ...toReplyPreview(replyTarget, myUserId, nicknameOf(replyTarget.senderId)),
        }
      : null,
    clearReply,
    sendText: sendTextWithReply,
    sendImages: sendImagesWithReply,
    longPressedMessage,
    menuActions: longPressedMessage ? pressedActions : [],
    longPressHandlerOf,
    closeMenu,
    selectAction,
  };
}
