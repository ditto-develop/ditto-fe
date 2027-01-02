"use client";

import styled from "styled-components";
import { EXIT_REASON_OPTIONS, WANTS_TO_CONTINUE_OPTIONS } from "@/features/rating/model/labels";
import {
  selectMeetingStatus,
  showsWantsToContinue,
  type ReviewQuestions,
} from "@/features/rating/model/reviewQuestions";
import type { OneOnOneReviewFormValue } from "@/features/rating/model/types";
import { ChoiceChips } from "@/features/rating/ui/ChoiceChips";
import { MeetingStatusSelect } from "@/features/rating/ui/MeetingStatusSelect";
import { RatingField } from "@/features/rating/ui/RatingField";

const EXIT_REASON_TITLE = "대화방을 나가신 이유가 무엇인가요?";
const WANTS_TO_CONTINUE_TITLE = "이번 상대와 대화를 더 이어가고 싶으셨나요?";

interface OneOnOneFirstQuestionProps {
  questions: ReviewQuestions;
  value: OneOnOneReviewFormValue;
  onChange: (value: OneOnOneReviewFormValue) => void;
}

/**
 * 1:1 평가 1번 문항. 직접 나갔으면 이유를, 아니면 만남 상태를 묻는다. 시간이 다 돼 끝난 방에서
 * '채팅만 했어요'를 고르면 바로 아래에 지속 의향을 펼친다 — 1번의 꼬리 질문이라 번호를 붙이지 않는다.
 */
export function OneOnOneFirstQuestion({ questions, value, onChange }: OneOnOneFirstQuestionProps) {
  if (questions.asksExitReason) {
    return (
      <RatingField title={`1. ${EXIT_REASON_TITLE}`} required>
        <ChoiceChips
          label={EXIT_REASON_TITLE}
          options={EXIT_REASON_OPTIONS}
          value={value.exitReason}
          onChange={(exitReason) => onChange({ ...value, exitReason })}
        />
      </RatingField>
    );
  }

  return (
    <QuestionWithFollowUp>
      <RatingField title="1. 많이 친해졌나요?" required>
        <MeetingStatusSelect
          value={value.meetingStatus}
          onChange={(meetingStatus) => onChange(selectMeetingStatus(value, meetingStatus))}
        />
      </RatingField>

      {showsWantsToContinue(questions, value) && (
        <RatingField title={WANTS_TO_CONTINUE_TITLE} required>
          <ChoiceChips
            label={WANTS_TO_CONTINUE_TITLE}
            options={WANTS_TO_CONTINUE_OPTIONS}
            value={value.wantsToContinue === null ? null : value.wantsToContinue ? "YES" : "NO"}
            onChange={(answer) => onChange({ ...value, wantsToContinue: answer === "YES" })}
          />
        </RatingField>
      )}
    </QuestionWithFollowUp>
  );
}

/* 꼬리 질문은 다음 문항(space-8)보다 1번에 가깝게 붙인다. */
const QuestionWithFollowUp = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
`;
