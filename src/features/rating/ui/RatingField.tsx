"use client";

import type { ReactNode } from "react";
import styled from "styled-components";

interface RatingFieldProps {
  title: string;
  required?: boolean;
  children: ReactNode;
}

/** 평가 문항 한 칸 — 제목(필수면 *)과 입력. */
export function RatingField({ title, required = false, children }: RatingFieldProps) {
  return (
    <FieldSection>
      <FieldTitle>
        {title} {required && <Required>*</Required>}
      </FieldTitle>
      {children}
    </FieldSection>
  );
}

const FieldSection = styled.section`
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
`;

const FieldTitle = styled.h2`
  margin: 0;
  font-size: var(--typography-label-1-normal-font-size);
  font-weight: var(--typography-label-1-normal-font-weight);
  line-height: var(--typography-label-1-normal-line-height);
  letter-spacing: var(--typography-label-1-normal-letter-spacing);
  color: var(--color-semantic-label-normal);
`;

const Required = styled.span`
  color: var(--color-semantic-status-negative);
`;
