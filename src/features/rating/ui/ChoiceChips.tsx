"use client";

import styled from "styled-components";
import { MultiSelectChip } from "@/shared/ui";

interface ChoiceChipsProps<T extends string> {
  /** 문항 제목. 스크린리더가 선택지 묶음의 이름으로 읽는다. */
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | null;
  onChange: (value: T) => void;
}

/** 평가 문항의 단일 선택 칩. 고른 칩을 다시 눌러도 해제되지 않는다. */
export function ChoiceChips<T extends string>({ label, options, value, onChange }: ChoiceChipsProps<T>) {
  return (
    <ChipGrid role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <MultiSelectChip
          key={option.value}
          role="radio"
          option={option}
          size="medium"
          selectedValues={value ? [value] : []}
          sizeConfig={{
            height: "var(--space-10)",
            padding: "var(--space-2) var(--space-3)",
          }}
          onClick={() => onChange(option.value)}
        />
      ))}
    </ChipGrid>
  );
}

const ChipGrid = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
`;
