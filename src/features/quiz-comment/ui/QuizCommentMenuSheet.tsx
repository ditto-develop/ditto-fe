"use client";

import styled from "styled-components";

import { QuizCommentSheet } from "@/features/quiz-comment/ui/QuizCommentSheet";

type QuizCommentMenuSheetProps = {
  nickname: string;
  isMine: boolean;
  onReport: () => void;
  onBlock: () => void;
  onDelete: () => void;
  onClose: () => void;
};

/** 댓글 ⋯ 메뉴(기획 QC-03). 남의 글은 신고·차단, 내 글은 지우기. */
export function QuizCommentMenuSheet({ nickname, isMine, onReport, onBlock, onDelete, onClose }: QuizCommentMenuSheetProps) {
  return (
    <QuizCommentSheet label="댓글 메뉴" onClose={onClose} testId="quiz-comment-menu">
      <Title>{isMine ? "내 댓글" : `${nickname}님의 댓글`}</Title>
      <Items>
        {isMine ? (
          <Item type="button" onClick={onDelete}>
            <ItemTitle $danger>지우기</ItemTitle>
          </Item>
        ) : (
          <>
            <Item type="button" onClick={onReport}>
              <ItemTitle $danger>신고하기</ItemTitle>
              <ItemDescription>24시간 안에 확인하고 조치해요</ItemDescription>
            </Item>
            <ItemDivider />
            <Item type="button" onClick={onBlock}>
              <ItemTitle>차단하기</ItemTitle>
              <ItemDescription>서로 댓글이 보이지 않고 매칭도 되지 않아요</ItemDescription>
            </Item>
          </>
        )}
      </Items>
    </QuizCommentSheet>
  );
}

const Title = styled.h2`
  margin: 0 0 var(--space-2);
  font-size: var(--typography-headline-2-font-size);
  font-weight: 700;
  line-height: var(--typography-headline-2-line-height);
  letter-spacing: var(--typography-headline-2-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Items = styled.div`
  display: flex;
  flex-direction: column;
`;

const ItemDivider = styled.hr`
  margin: 0;
  border: none;
  border-top: 1px solid var(--color-semantic-line-normal-alternative);
`;

const Item = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  width: 100%;
  padding: var(--space-3) 0;
  border: none;
  background: none;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
`;

const ItemTitle = styled.span<{ $danger?: boolean }>`
  font-size: var(--typography-body-1-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-body-1-normal-line-height);
  letter-spacing: var(--typography-body-1-normal-letter-spacing);
  color: ${({ $danger }) =>
    $danger ? "var(--color-semantic-status-negative)" : "var(--color-semantic-label-normal)"};
`;

const ItemDescription = styled.span`
  font-size: var(--typography-caption-1-font-size);
  font-weight: var(--typography-caption-1-font-weight);
  line-height: var(--typography-caption-1-line-height);
  letter-spacing: var(--typography-caption-1-letter-spacing);
  color: var(--color-semantic-label-alternative);
`;
