"use client";

import { MEETING_STATUS_OPTIONS } from "@/features/rating/model/labels";
import type { MeetingStatus } from "@/features/rating/model/types";
import { ChoiceChips } from "@/features/rating/ui/ChoiceChips";

interface MeetingStatusSelectProps {
  value: MeetingStatus | null;
  onChange: (value: MeetingStatus) => void;
}

export function MeetingStatusSelect({ value, onChange }: MeetingStatusSelectProps) {
  return (
    <ChoiceChips label="많이 친해졌나요?" options={MEETING_STATUS_OPTIONS} value={value} onChange={onChange} />
  );
}
