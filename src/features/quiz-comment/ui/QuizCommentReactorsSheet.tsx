"use client";

import { useState } from "react";
import styled from "styled-components";

import { useQuizCommentReactors } from "@/features/quiz-comment/hooks/useQuizCommentReactors";
import type { QuizCommentReactionType, QuizCommentReactors } from "@/features/quiz-comment/model/types";
import { QuizCommentSheet } from "@/features/quiz-comment/ui/QuizCommentSheet";
import { DEFAULT_AVATAR_URL, toAvatarImageUrl } from "@/shared/lib/avatar";
import { SkeletonBlock } from "@/shared/ui";

type QuizCommentReactorsSheetProps = {
  commentId: number;
  /** 길게 누른 칩의 종류. 이 탭을 먼저 연다. */
  initialType: QuizCommentReactionType;
  onClose: () => void;
};

/** 공감 칩을 길게 누르면 뜨는 누른 사람 목록. 프사·닉네임만 보이고 눌러도 프로필로 가지 않는다. */
export function QuizCommentReactorsSheet({ commentId, initialType, onClose }: QuizCommentReactorsSheetProps) {
  const state = useQuizCommentReactors(commentId);

  return (
    <QuizCommentSheet label="공감한 사람" onClose={onClose} testId="quiz-comment-reactors">
      <Title>공감한 사람</Title>
      {state.status === "loading" && <SkeletonBlock $width="100%" $height="160px" />}
      {state.status === "error" && <Message>{state.message}</Message>}
      {state.status === "loaded" && state.data.length === 0 && <Message>아직 공감한 사람이 없어요</Message>}
      {state.status === "loaded" && state.data.length > 0 && (
        <ReactorTabs groups={state.data} initialType={initialType} />
      )}
    </QuizCommentSheet>
  );
}

function ReactorTabs({ groups, initialType }: { groups: QuizCommentReactors[]; initialType: QuizCommentReactionType }) {
  const [selectedType, setSelectedType] = useState(initialType);
  // 연 사이에 그 종류 공감이 모두 취소됐으면 첫 탭을 보인다.
  const selected = groups.find((group) => group.type === selectedType) ?? groups[0];

  return (
    <>
      <Tabs role="tablist" aria-label="공감 종류">
        {groups.map((group) => (
          <Tab
            key={group.type}
            type="button"
            role="tab"
            aria-selected={group.type === selected.type}
            aria-label={`${group.label} ${group.reactors.length}`}
            $selected={group.type === selected.type}
            onClick={() => setSelectedType(group.type)}
          >
            <span aria-hidden>{group.emoji}</span>
            {group.reactors.length}
          </Tab>
        ))}
      </Tabs>
      <List role="tabpanel" aria-label={selected.label}>
        {selected.reactors.map((reactor, index) => (
          <Row key={index} data-testid="quiz-comment-reactor">
            <Avatar src={toAvatarImageUrl(reactor.profileImageUrl) ?? DEFAULT_AVATAR_URL} alt="" />
            <Name $left={reactor.nickname === null}>{reactor.nickname ?? "탈퇴한 회원"}</Name>
            {reactor.isMe && <MeBadge>나</MeBadge>}
          </Row>
        ))}
      </List>
    </>
  );
}

const Title = styled.h2`
  margin: 0 0 var(--space-4);
  font-size: var(--typography-heading-2-font-size);
  font-weight: 700;
  line-height: var(--typography-heading-2-line-height);
  letter-spacing: var(--typography-heading-2-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Tabs = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
`;

const Tab = styled.button<{ $selected: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: var(--space-8);
  padding: 0 var(--space-3);
  border: 1px solid
    ${({ $selected }) =>
      $selected ? "var(--color-semantic-primary-normal)" : "var(--color-semantic-line-normal-normal)"};
  border-radius: var(--space-4);
  background-color: ${({ $selected }) =>
    $selected ? "var(--color-semantic-inverse-primary)" : "var(--color-semantic-background-normal-normal)"};
  font-family: inherit;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-label-1-normal-line-height);
  color: var(--color-semantic-label-normal);
  cursor: pointer;
`;

const List = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`;

const Row = styled.li`
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--space-12);
`;

const Avatar = styled.img`
  flex-shrink: 0;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: 50%;
  object-fit: cover;
  background-color: var(--color-semantic-fill-normal);
`;

const Name = styled.span<{ $left: boolean }>`
  overflow: hidden;
  font-size: var(--typography-body-2-normal-font-size);
  font-weight: 600;
  line-height: var(--typography-body-2-normal-line-height);
  color: ${({ $left }) => ($left ? "var(--color-semantic-label-assistive)" : "var(--color-semantic-label-normal)")};
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const MeBadge = styled.span`
  flex-shrink: 0;
  padding: 0 var(--space-2);
  border-radius: var(--space-2);
  background-color: var(--color-semantic-fill-normal);
  font-size: var(--typography-caption-1-font-size);
  font-weight: 600;
  line-height: var(--typography-caption-1-line-height);
  color: var(--color-semantic-label-alternative);
`;

const Message = styled.p`
  margin: var(--space-8) 0;
  font-size: var(--typography-body-2-normal-font-size);
  line-height: var(--typography-body-2-normal-line-height);
  color: var(--color-semantic-label-alternative);
  text-align: center;
`;
