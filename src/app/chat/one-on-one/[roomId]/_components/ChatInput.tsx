"use client";

import type { ChangeEvent, ReactNode } from "react";
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import type { CounterpartProfile } from "@/features/chat/api/counterpartApi";
import { CHAT_UNKNOWN_SENDER_NICKNAME } from "@/features/chat/model/constants";
import styled from "styled-components";

import {
  CHAT_IMAGE_MAX_COUNT,
  CHAT_IMAGE_MAX_SIZE_BYTES,
  CHAT_TEXT_MAX_LENGTH,
  containsForbiddenWord,
} from "@/features/chat";
import { CHAT_KEYBOARD_ANIMATION_MS } from "@/features/chat/hooks/useChatKeyboardInset";
import { useToast } from "@/context/ToastContext";
import { AlertModal, Icon } from "@/shared/ui";
import { ChatReplyBar } from "@/app/chat/_components/ChatReplyBar";
import { moveMentions, trimDraft } from "@/features/chat/lib/chatMention";
import type { MentionDraft } from "@/features/chat/lib/chatMention";
import type { ReplyBarState } from "@/features/chat/lib/chatReply";
import type { ChatMention } from "@/features/chat/model/types";

/**
 * 8.1 "질문 보내기" 로 입력창 위에 붙인 문항(Figma 3279:35005). 붙어 있는 동안은
 * - 전송이 텍스트 대신 `onSend` 로 간다(STOMP QUIZ_CARD 프레임 — 카드와 한마디를 한 번에).
 * - 글이 비어도 보낼 수 있다(Figma 주석 "텍스트 없어도 전송 버튼 활성").
 * - 사진 첨부는 숨긴다 — 문항 카드와 사진이 한 번에 나갈 수 없다.
 */
export type ChatInputQuizAttachment = {
  preview: ReactNode;
  onSend: (content: string) => Promise<void>;
};

interface ChatInputProps {
  /** 그룹 방에서만 넘긴다. `@`로 골라 부를 수 있는 참여자다. */
  mentionMembers?: CounterpartProfile[];
  onSend: (content: string, mentions: ChatMention[]) => Promise<void>;
  /** 이미지 첨부. 미지정 시 첨부 버튼을 숨긴다. */
  onSendImages?: (files: File[]) => Promise<void>;
  disabled?: boolean;
  quizAttachment?: ChatInputQuizAttachment | null;
  /** 답장 대상. 붙는 순간 입력창에 포커스를 준다. 질문 카드를 보내도 떼지 않는다. */
  reply?: ReplyBarState | null;
}

/** BE가 code 0001로 거절하는 상한과 동일하게 맞춘다. */
const MAX_MESSAGE_LENGTH = CHAT_TEXT_MAX_LENGTH;
const TEXTAREA_MAX_HEIGHT = 190;

export function ChatInput({
  mentionMembers,
  onSend,
  onSendImages,
  disabled,
  quizAttachment,
  reply,
}: ChatInputProps) {
  const [value, setValue] = useState("");
  /** 목록에서 고른 언급. 직접 친 `@닉네임`은 들어가지 않는다. */
  const [mentions, setMentions] = useState<ChatMention[]>([]);
  const [caret, setCaret] = useState<number | null>(null);
  const restoreCaret = useRef<number | null>(null);
  const [sending, setSending] = useState(false);
  /** 금칙어 확인 대기 중인 문장. null 이면 확인 모달이 닫혀 있다. */
  const [pendingForbidden, setPendingForbidden] = useState<MentionDraft | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { showToast } = useToast();

  const replyMessageId = reply?.messageId ?? null;
  useEffect(() => {
    if (replyMessageId !== null) textareaRef.current?.focus();
  }, [replyMessageId]);

  const handleSend = () => {
    const draft = trimDraft({ content: value, mentions });
    if ((!draft.content && !quizAttachment) || sending || disabled) return;

    /**
     * 금칙어가 있으면 한 번 더 묻는다.
     *
     * 예전에는 입력창 위 배너로 알리기만 하고 전송은 그대로 됐다 — 경고를 못 본 채 나가는
     * 메시지가 그대로 남았다(2026-09-15 QA). 그렇다고 바로 막지는 않는다: 매칭은 부분 일치라
     * `불알친구` 같은 정상 문장을 오탐하고, 그때 보낼 길이 아예 없으면 대화가 끊긴다.
     */
    if (containsForbiddenWord(draft.content)) {
      setPendingForbidden(draft);
      return;
    }

    void sendDraft(draft);
  };

  const sendDraft = async (draft: MentionDraft) => {
    setSending(true);
    try {
      // 질문 카드에 덧붙인 한마디에는 언급을 붙일 수 없다(서버가 TEXT 전송에서만 받는다).
      await (quizAttachment
        ? quizAttachment.onSend(draft.content)
        : onSend(draft.content, draft.mentions));
      setValue("");
      setMentions([]);
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
        textareaRef.current.style.overflowY = "hidden";
      }
    } catch (err: unknown) {
      // 소켓이 끊긴 상태의 전송 실패는 입력값을 지우지 않고 그대로 알린다.
      showToast(err instanceof Error ? err.message : "메시지를 보내지 못했어요.", "error");
    } finally {
      setSending(false);
    }
  };

  const confirmForbidden = () => {
    const draft = pendingForbidden;
    setPendingForbidden(null);
    if (draft) void sendDraft(draft);
  };

  /** 고쳐 쓰겠다는 뜻이니 입력창으로 돌려보낸다 — 키보드가 닫혀 있으면 다시 올라온다. */
  const cancelForbidden = () => {
    setPendingForbidden(null);
    textareaRef.current?.focus();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    // 같은 파일을 연속으로 고를 수 있도록 값을 비운다.
    event.target.value = "";
    if (selected.length === 0 || !onSendImages) return;

    const oversized = selected.filter((file) => file.size > CHAT_IMAGE_MAX_SIZE_BYTES);
    if (oversized.length > 0) showToast("이미지는 10MB 이하만 보낼 수 있어요.", "error");

    const accepted = selected
      .filter((file) => file.size <= CHAT_IMAGE_MAX_SIZE_BYTES)
      .slice(0, CHAT_IMAGE_MAX_COUNT);
    if (accepted.length === 0) return;

    setSending(true);
    try {
      await onSendImages(accepted);
    } catch {
      showToast("이미지를 보내지 못했어요.", "error");
    } finally {
      setSending(false);
    }
  };

  const handleInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, TEXTAREA_MAX_HEIGHT)}px`;
    el.style.overflowY = el.scrollHeight > TEXTAREA_MAX_HEIGHT ? "auto" : "hidden";
  };

  // 이메일이나 URL 중간의 @는 건드리지 않는다. 한글 조합 중인 자모도 검색할 수 있다.
  const query = !disabled && !quizAttachment && mentionMembers && caret !== null
    ? value.slice(0, caret).match(/(?:^|\s)@([a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ]*)$/)?.[1]
    : undefined;
  const suggestions = query === undefined || !mentionMembers ? [] : mentionMembers.filter(
    ({ nickname }) => nickname && nickname !== CHAT_UNKNOWN_SENDER_NICKNAME &&
      nickname.toLowerCase().startsWith(query.toLowerCase()),
  );

  const changeValue = (next: string, picked: ChatMention[] = []) => {
    setMentions([...moveMentions(value, next, mentions), ...picked]);
    setValue(next);
  };

  const insertMention = ({ userId, nickname }: CounterpartProfile) => {
    if (caret === null || query === undefined) return;
    const start = caret - query.length - 1;
    const end = start + 1 + nickname.length;
    const suffix = value.slice(caret).replace(/^[a-zA-Z0-9가-힣ㄱ-ㅎㅏ-ㅣ]*/, "");
    const next = `${value.slice(0, start)}@${nickname}${suffix.startsWith(" ") ? "" : " "}${suffix}`;
    if (next.length > MAX_MESSAGE_LENGTH) {
      showToast("메시지 길이 제한을 초과했어요.", "error");
      return;
    }
    restoreCaret.current = end + 1;
    changeValue(next, [{ memberId: userId, start, end }]);
    setCaret(null);
  };

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el || restoreCaret.current === null) return;
    const position = restoreCaret.current;
    restoreCaret.current = null;
    el.focus();
    el.setSelectionRange(position, position);
    handleInput();
  }, [value]);

  const canSend = (value.trim().length > 0 || !!quizAttachment) && !sending && !disabled;
  const hasForbiddenWord = containsForbiddenWord(value);

  return (
    <Outer
      $hasAttachment={!!quizAttachment || !!reply}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setCaret(null);
      }}
    >
      {hasForbiddenWord && (
        <InputWarning role="status">채팅 내 금칙어가 있습니다.</InputWarning>
      )}
      {reply && <ChatReplyBar {...reply} />}
      {quizAttachment?.preview}
      {suggestions.length > 0 && (
        <Suggestions role="group" aria-label="태그할 참여자">
          {suggestions.map((member) => (
            <MentionOption
              key={member.userId}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertMention(member)}
            >
              @{member.nickname}
            </MentionOption>
          ))}
        </Suggestions>
      )}
      <FieldWrapper>
        {onSendImages && !quizAttachment && (
          <>
            <AttachButton
              type="button"
              aria-label="이미지 첨부"
              /**
               * 전송 버튼과 같은 이유로 포커스를 뺏지 않는다. 기본 동작대로 입력창의 포커스가
               * 풀리면 **키보드가 닫히면서** 입력창이 아래로 내려앉는데, 그 위로 사진 선택
               * 시트가 올라와 입력창만 사라진 것처럼 보였다(2026-09-17 QA).
               */
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || disabled}
            >
              <Icon name="action.camera" size={20} />
            </AttachButton>
            <HiddenFileInput
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
            />
          </>
        )}
        <TextArea
          ref={textareaRef}
          data-chat-composer=""
          value={value}
          onChange={(event) => {
            changeValue(event.target.value);
            setCaret(event.target.selectionStart);
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setCaret(null);
          }}
          onInput={handleInput}
          placeholder={quizAttachment ? "한마디 덧붙여 보세요 (선택)" : "텍스트를 입력해 주세요."}
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          disabled={disabled}
        />
        <SendButton
          /**
           * 버튼을 누르면 기본 동작으로 입력창의 포커스가 풀려 **키보드가 닫힌다**. 그러면
           * 시각 뷰포트가 커지는데 목록의 scrollTop 은 그대로라 마지막 메시지가 화면 밖으로
           * 밀려난다 — 사용자에게는 "보내자마자 대화가 내려가 버린다"로 보였다(2026-09-15 QA).
           */
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleSend}
          disabled={!canSend}
          $active={canSend}
        >
          <img src="/icons/action/send.svg" alt="전송" width={18} height={18} />
        </SendButton>
      </FieldWrapper>

      <AlertModal
        isOpen={pendingForbidden !== null}
        title="금칙어가 포함되어 있어요"
        message={"부적절한 표현이 있는 것 같아요.\n그래도 이대로 보낼까요?"}
        confirmParams={{ text: "보내기", onClick: confirmForbidden, isDestructive: true }}
        cancelParams={{ text: "고칠래요", onClick: cancelForbidden }}
        onClose={cancelForbidden}
      />
    </Outer>
  );
}

const Outer = styled.div<{ $hasAttachment: boolean }>`
  position: relative;
  flex-shrink: 0;
  background-color: var(--color-semantic-background-normal-normal);
  padding: var(--space-4) var(--space-4) var(--chat-input-bottom-padding);
  box-sizing: border-box;
  transition: padding-bottom ${CHAT_KEYBOARD_ANIMATION_MS}ms ease-out;

  /* 문항 미리보기·답장 바가 붙으면 위에 선을 긋고 미리보기·입력창을 10px 간격으로 쌓는다(Figma 3279:35066). */
  ${({ $hasAttachment }) =>
    $hasAttachment &&
    `
    display: flex;
    flex-direction: column;
    gap: var(--spacing-10px);
    padding-top: var(--spacing-10px);
    border-top: 1px solid var(--color-semantic-background-normal-alternative);
  `}
`;

const Suggestions = styled.div`
  position: absolute;
  bottom: 100%;
  left: var(--space-4);
  right: var(--space-4);
  z-index: 1;
  max-height: var(--space-36);
  overflow-y: auto;
  background: var(--color-semantic-background-elevated-alternative);
  border-radius: var(--radius-radi-4);
  box-shadow: var(--style-semantic-shadow-emphasize);
`;

const MentionOption = styled.button`
  display: block;
  width: 100%;
  padding: var(--space-3) var(--space-4);
  border: none;
  background: transparent;
  color: var(--color-semantic-label-normal);
  text-align: left;
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: var(--typography-body-2-normal-font-weight);
  line-height: var(--typography-body-2-normal-line-height);
  letter-spacing: var(--typography-body-2-normal-letter-spacing);
  cursor: pointer;
`;

const InputWarning = styled.div`
  position: absolute;
  left: var(--space-4);
  right: var(--space-4);
  bottom: calc(100% + var(--space-3));
  z-index: 10;
  padding: var(--spacing-10px) var(--space-4);
  border-radius: var(--space-3);
  background-color: var(--color-semantic-inverse-background);
  color: var(--color-semantic-inverse-label);
  font-family: "Pretendard JP", sans-serif;
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-body-2-normal-line-height);
  letter-spacing: var(--typography-body-2-normal-letter-spacing);
  box-sizing: border-box;
`;

const FieldWrapper = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 56px;
  padding: 12px;
  border-radius: 12px;
  border: 1px solid rgba(108, 101, 95, 0.16);
  box-shadow: 0px 1px 2px 0px rgba(0, 0, 0, 0.03);
  background: transparent;
  box-sizing: border-box;
`;

const AttachButton = styled.button`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  background: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  opacity: 0.6;

  &:disabled {
    cursor: default;
    opacity: 0.3;
  }
`;

const HiddenFileInput = styled.input`
  display: none;
`;

const TextArea = styled.textarea`
  flex: 1;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  padding: 0 4px;
  font-family: inherit;
  font-size: var(--typography-body-1-normal-font-size);
  line-height: 1.5;
  font-weight: 400;
  letter-spacing: 0.0912px;
  color: var(--color-semantic-label-normal);
  max-height: 190px;
  overflow-y: hidden;
  box-sizing: border-box;

  &::placeholder {
    color: var(--color-semantic-label-assistive);
  }
`;

const SendButton = styled.button<{ $active: boolean }>`
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  cursor: ${({ $active }) => ($active ? "pointer" : "default")};
  background-color: var(--color-semantic-primary-normal);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  opacity: ${({ $active }) => ($active ? 1 : 0.4)};
  transition: opacity 0.15s;
  padding: 7px;
  box-sizing: border-box;
`;
