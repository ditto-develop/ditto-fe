"use client";

import { useCallback, useEffect, useState } from "react";

import { useToast } from "@/context/ToastContext";
import { getMessageActions, toParentMessage } from "@/features/chat/lib/chatReply";
import type { ChatMessageAction } from "@/features/chat/lib/chatReply";
import type { ChatMessage, ChatParentMessage } from "@/features/chat/model/types";

type UseChatReplyResult = {
  /** 답장 바에 붙은 원문. 다음 TEXT 또는 첫 IMAGE 에 parentMessageId 로 실린다. */
  replyTarget: ChatParentMessage | null;
  clearReply: () => void;
  /** 길게 누른 메시지. 메뉴가 닫혀 있으면 null. */
  menuMessage: ChatMessage | null;
  menuActions: ChatMessageAction[];
  /** 말풍선에 걸 길게 누르기 동작. 메뉴에 띄울 게 없는 메시지면 undefined 라 누르기 자체를 걸지 않는다. */
  longPressHandlerOf: (message: ChatMessage) => (() => void) | undefined;
  closeMenu: () => void;
  selectAction: (action: ChatMessageAction) => void;
};

/**
 * 말풍선 길게 누르기 메뉴(답장·복사)와 답장 대상. 1:1·그룹 방이 같이 쓴다.
 * canReply 는 입력창을 쓸 수 있는 상태와 같다 — 방이 끝나거나 나가면 붙어 있던 답장도 뗀다.
 */
export function useChatReply(canReply: boolean): UseChatReplyResult {
  const { showToast } = useToast();
  const [replyTarget, setReplyTarget] = useState<ChatParentMessage | null>(null);
  const [menuMessage, setMenuMessage] = useState<ChatMessage | null>(null);

  useEffect(() => {
    if (!canReply) setReplyTarget(null);
  }, [canReply]);

  const clearReply = useCallback(() => setReplyTarget(null), []);
  const closeMenu = useCallback(() => setMenuMessage(null), []);

  const longPressHandlerOf = useCallback(
    (message: ChatMessage) =>
      getMessageActions(message, canReply).length === 0
        ? undefined
        : () => setMenuMessage(message),
    [canReply],
  );

  const copyText = useCallback(
    async (content: string) => {
      try {
        await navigator.clipboard.writeText(content);
        showToast("복사했어요.", "default");
      } catch {
        showToast("복사하지 못했어요.", "error");
      }
    },
    [showToast],
  );

  const selectAction = useCallback(
    (action: ChatMessageAction) => {
      const message = menuMessage;
      setMenuMessage(null);
      if (!message) return;

      if (action === "copy") {
        void copyText(message.content);
        return;
      }
      setReplyTarget(toParentMessage(message));
    },
    [copyText, menuMessage],
  );

  return {
    replyTarget,
    clearReply,
    menuMessage,
    menuActions: menuMessage ? getMessageActions(menuMessage, canReply) : [],
    longPressHandlerOf,
    closeMenu,
    selectAction,
  };
}
