"use client";

import styled from "styled-components";

import type { QuizHistoryAnswer } from "@/features/records/model/types";
import { ChoiceBar } from "@/features/records/ui/RecordResultList";

type QuizCommentQuestionCardProps = {
  question: QuizHistoryAnswer;
};

/** 댓글 화면 맨 위 — 질문과 선택지 비율, 내 답 강조(기획 QC-02). 막대는 결과 화면과 같다. */
export function QuizCommentQuestionCard({ question }: QuizCommentQuestionCardProps) {
  return (
    <Card data-testid="quiz-comment-question">
      <Question>{question.question}</Question>
      <Choices>
        {question.choices.map((choice) => (
          <ChoiceBar key={choice.choiceId} choice={choice} mine={choice.choiceId === question.myChoiceId} />
        ))}
      </Choices>
    </Card>
  );
}

const Card = styled.section`
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--space-3);
  background-color: var(--color-semantic-background-normal-alternative);
`;

const Question = styled.h2`
  margin: 0;
  font-size: var(--typography-headline-2-font-size);
  font-weight: 700;
  line-height: var(--typography-headline-2-line-height);
  letter-spacing: var(--typography-headline-2-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Choices = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
`;
