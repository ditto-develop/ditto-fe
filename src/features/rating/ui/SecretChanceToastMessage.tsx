"use client";

import { useEffect, useRef } from "react";
import styled from "styled-components";
import { Body2Normal } from "@/shared/ui";

interface SecretChanceToastMessageProps {
  /** 토스트가 실제로 떴을 때 한 번 부른다. */
  onShown: () => void;
}

/**
 * 평가 제출 + 시크릿 매칭 기회 안내. 토스트는 이미 하나가 떠 있으면 새 것을 버리므로, 띄우라고 부른 시점이
 * 아니라 **이 문구가 화면에 붙은 시점**에 노출을 센다.
 */
export function SecretChanceToastMessage({ onShown }: SecretChanceToastMessageProps) {
  const reported = useRef(false);

  useEffect(() => {
    if (reported.current) return;
    reported.current = true;
    onShown();
  }, [onShown]);

  return (
    <Message $color="white" $weight="semibold">
      {"평가를 제출했어요.\n새로운 상대를 만날 기회가 있어요!"}
    </Message>
  );
}

/* 문자열 토스트(ToastContext)와 같은 모양. 한 줄에 안 들어가 문장 단위로 줄을 바꾼다. */
const Message = styled(Body2Normal)`
  opacity: 0.88;
  white-space: pre-line;
  word-break: keep-all;
`;
