import styled from "styled-components";
import { StarIcon } from "@/shared/ui";

/** 숫자에 표시한 소수점 한 자리까지 마지막 별에 반영한다. */
export function RatingStars({ score }: { score: number }) {
    const tenths = Math.round(Number(score.toFixed(1)) * 10);
    return (
        <Stars aria-hidden="true">
            {Array.from({ length: 5 }, (_, index) => {
                const percent = Math.min(100, Math.max(0, (tenths - index * 10) * 10));
                return (
                    <StarSlot key={index} data-fill-percent={percent}>
                        <EmptyStar />
                        {percent > 0 && <FilledStar $percent={percent} />}
                    </StarSlot>
                );
            })}
        </Stars>
    );
}

const Stars = styled.div`
  display: flex;
  align-items: center;
  gap: var(--spacing-2px);
  margin-right: var(--space-2);
`;

const StarSlot = styled.span`
  position: relative;
  flex-shrink: 0;
  width: var(--space-6);
  height: var(--space-6);
`;

const EmptyStar = styled(StarIcon)`
  display: block;
  width: 100%;
  height: 100%;
  color: var(--color-semantic-background-normal-normal);
`;

const FilledStar = styled(EmptyStar)<{ $percent: number }>`
  position: absolute;
  inset: 0;
  color: var(--color-semantic-status-positive);
  clip-path: inset(0 ${({ $percent }) => 100 - $percent}% 0 0);
`;
