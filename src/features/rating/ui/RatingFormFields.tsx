"use client";

import type { ReactNode } from "react";
import styled from "styled-components";
import { RatingStarInput } from "@/shared/ui";
import { CommentField } from "@/features/rating/ui/CommentField";
import { MeetingStatusSelect } from "@/features/rating/ui/MeetingStatusSelect";
import { RatingField } from "@/features/rating/ui/RatingField";
import type { ReviewFormValue } from "@/features/rating/model/types";

interface RatingFormFieldsProps<T extends ReviewFormValue> {
  value: T;
  onChange: (value: T) => void;
  onCommentFocusChange?: (focused: boolean) => void;
  /** 1번 문항. 없으면 만남 상태를 묻는다(그룹). 1:1 은 종료 유형에 따라 바뀐다. */
  firstQuestion?: ReactNode;
}

export function RatingFormFields<T extends ReviewFormValue>({
  value,
  onChange,
  onCommentFocusChange,
  firstQuestion,
}: RatingFormFieldsProps<T>) {
  return (
    <Fields>
      {firstQuestion ?? (
        <RatingField title="1. 많이 친해졌나요?" required>
          <MeetingStatusSelect
            value={value.meetingStatus}
            onChange={(meetingStatus) => onChange({ ...value, meetingStatus })}
          />
        </RatingField>
      )}

      <RatingField title="2. 별점 평가" required>
        <StarCenter>
          <RatingStarInput
            value={value.rating}
            onChange={(rating) => onChange({ ...value, rating })}
          />
        </StarCenter>
      </RatingField>

      <RatingField title="3. 한줄 코멘트">
        <CommentField
          value={value.comment}
          onChange={(comment) => onChange({ ...value, comment })}
          onFocusChange={onCommentFocusChange}
        />
      </RatingField>
    </Fields>
  );
}

const Fields = styled.div`
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
`;

const StarCenter = styled.div`
  display: flex;
  justify-content: center;
`;
