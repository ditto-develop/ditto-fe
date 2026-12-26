"use client";

import { type FormEvent, type RefObject, useState } from "react";
import styled from "styled-components";

import { containsBlockedCommentContent } from "@/features/quiz-comment/lib/commentFilter";

/** 서버 `QuizComment` 내용 한도와 같다(기획 1~100자). */
export const QUIZ_COMMENT_MAX_LENGTH = 100;

const DEFAULT_HINT = "닉네임과 프로필, 내 답이 함께 보여요";
const BLOCKED_WARNING = "연락처나 링크, 부적절한 표현은 남길 수 없어요";

export type QuizCommentSubmitResult = { submitted: true } | { submitted: false; errorMessage: string };

type QuizCommentComposerProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  /** 답글을 다는 중이면 그 댓글 작성자 닉네임. */
  replyToNickname: string | null;
  /** 키보드가 열려 있으면 아래 안전 영역 여백을 뺀다. */
  keyboardOpen: boolean;
  onCancelReply: () => void;
  /** 성공하면 입력을 비운다. 실패하면 입력을 그대로 둔다(기획 엣지 케이스). */
  onSubmit: (content: string) => Promise<QuizCommentSubmitResult>;
};

/**
 * 댓글 화면 하단 입력창(기획 QC-02). 한 줄, 줄바꿈 없이 100자까지.
 * 걸러야 할 내용이거나 보내지 못하면 입력을 둔 채 위 안내 줄을 경고로 바꾼다.
 * 토스트로 띄우지 않는 이유: 앱에서는 키보드가 화면 아래를 덮어 토스트가 가려진다.
 */
export function QuizCommentComposer({
  inputRef,
  replyToNickname,
  keyboardOpen,
  onCancelReply,
  onSubmit,
}: QuizCommentComposerProps) {
  const [value, setValue] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previousReplyToNickname, setPreviousReplyToNickname] = useState(replyToNickname);
  const content = value.trim();
  const canSubmit = content.length > 0 && !submitting;

  // 다른 댓글에 답글을 달기 시작하면 앞선 경고를 지운다. 답글 대상이 사라져 풀릴 때(null)는 그 안내를 남긴다.
  if (replyToNickname !== previousReplyToNickname) {
    setPreviousReplyToNickname(replyToNickname);
    if (replyToNickname) setWarning(null);
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    if (containsBlockedCommentContent(content)) {
      setWarning(BLOCKED_WARNING);
      return;
    }
    // 보낼 때마다 지워야 같은 오류로 또 실패해도 경고가 다시 그려지고 화면 낭독기도 다시 읽는다.
    setWarning(null);
    setSubmitting(true);
    const result = await onSubmit(content);
    setSubmitting(false);
    if (!result.submitted) {
      setWarning(result.errorMessage);
      return;
    }
    setValue("");
  };

  const cancelReply = () => {
    setWarning(null);
    onCancelReply();
  };

  return (
    <Form onSubmit={handleSubmit} $keyboardOpen={keyboardOpen} data-testid="quiz-comment-composer">
      <HintRow>
        <ComposerHint warning={warning} replyToNickname={replyToNickname} onCancelReply={cancelReply} />
      </HintRow>
      <Field>
        <Input
          ref={inputRef}
          // useChatKeyboardInset 이 이 표식으로 입력창 포커스를 보고 키보드 높이를 잰다.
          data-chat-composer=""
          value={value}
          onChange={(event) => {
            setValue(toCommentInput(event.target.value));
            setWarning(null);
          }}
          placeholder={replyToNickname ? "답글을 남겨보세요" : "왜 이 답을 골랐어요?"}
          enterKeyHint="send"
          aria-label={replyToNickname ? "답글 입력" : "댓글 입력"}
        />
        {/* 누를 때 입력창 포커스를 뺏지 않는다. 키보드가 닫히며 화면이 출렁이지 않게(ChatInput 과 같은 이유). */}
        <SubmitButton type="submit" disabled={!canSubmit} onMouseDown={(event) => event.preventDefault()}>
          남기기
        </SubmitButton>
      </Field>
    </Form>
  );
}

type ComposerHintProps = Pick<QuizCommentComposerProps, "replyToNickname" | "onCancelReply"> & {
  warning: string | null;
};

function ComposerHint({ warning, replyToNickname, onCancelReply }: ComposerHintProps) {
  if (!warning && !replyToNickname) return <Hint>{DEFAULT_HINT}</Hint>;
  return (
    <>
      {warning ? <Warning role="alert">{warning}</Warning> : <Hint>{replyToNickname}님에게 답글</Hint>}
      {/* 경고가 떠 있어도 답글을 그만둘 수 있게 남긴다. */}
      {replyToNickname && (
        <CancelButton type="button" onMouseDown={(event) => event.preventDefault()} onClick={onCancelReply}>
          취소
        </CancelButton>
      )}
    </>
  );
}

/**
 * 한 줄로 만들고 100자에서 자른다. 붙여 넣은 줄바꿈은 공백이 된다.
 * 서버처럼 코드 포인트로 센다(input maxLength 는 이모지를 2자로 세서 쓰지 않는다).
 */
function toCommentInput(raw: string): string {
  const singleLine = raw.replace(/[\r\n]+/g, " ");
  const codePoints = Array.from(singleLine);
  return codePoints.length > QUIZ_COMMENT_MAX_LENGTH
    ? codePoints.slice(0, QUIZ_COMMENT_MAX_LENGTH).join("")
    : singleLine;
}

const Form = styled.form<{ $keyboardOpen: boolean }>`
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4)
    ${({ $keyboardOpen }) =>
      $keyboardOpen ? "var(--space-3)" : "calc(var(--space-3) + env(safe-area-inset-bottom, 0px))"};
  border-top: 1px solid var(--color-semantic-line-normal-alternative);
  background-color: var(--color-semantic-background-normal-normal);
`;

const HintRow = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--space-5);
`;

const Hint = styled.span`
  font-size: var(--typography-caption-1-font-size);
  font-weight: var(--typography-caption-1-font-weight);
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;

const Warning = styled(Hint)`
  color: var(--color-semantic-status-negative);
`;

/* 아래가 바로 입력칸이라 누르는 영역은 옆으로만 넓힌다. 위아래로 넓히면 입력칸 윗부분을 눌러도 답글이 풀린다. */
const CancelButton = styled.button`
  position: relative;

  &::after {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--space-1)) calc(-1 * var(--space-3));
  }

  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  font-size: var(--typography-caption-1-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-1-line-height);
  color: var(--color-semantic-label-normal);
  text-decoration: underline;
  cursor: pointer;
`;

const Field = styled.div`
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-1) var(--space-1) var(--space-4);
  border: 1px solid var(--color-semantic-line-normal-normal);
  border-radius: var(--space-3);
  background-color: var(--color-semantic-background-normal-normal);
`;

/* iOS 는 16px 미만 입력창에 포커스하면 화면을 확대한다. 본문 1 크기를 쓴다. */
const Input = styled.input`
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  outline: none;
  background: none;
  font-family: inherit;
  font-size: var(--typography-body-1-normal-font-size);
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);

  &::placeholder {
    color: var(--color-semantic-label-assistive);
  }
`;

const SubmitButton = styled.button`
  flex-shrink: 0;
  height: var(--space-10);
  padding: 0 var(--space-4);
  border: none;
  border-radius: var(--space-2);
  background-color: var(--color-semantic-inverse-background);
  font-family: inherit;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-label-1-normal-line-height);
  color: var(--color-semantic-inverse-label);
  cursor: pointer;

  &:disabled {
    background-color: var(--color-semantic-interaction-disable);
    color: var(--color-semantic-label-disable);
    cursor: default;
  }
`;
