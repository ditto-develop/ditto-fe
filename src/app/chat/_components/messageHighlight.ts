import { css } from "styled-components";

/**
 * 인용을 눌러 건너뛴 원문 줄을 잠깐 칠한다. 목록 좌우 여백(space-4)까지 띠로 넓혀 말풍선 모양과
 * 상관없이 한 줄로 보이게 한다. 줄 레이아웃은 건드리지 않도록 가상 요소로 그리고,
 * 줄에 data-highlighted 가 붙어 있는 동안만 칠한다.
 */
export const messageHighlight = css`
  position: relative;
  isolation: isolate;

  &::before {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--space-1)) calc(-1 * var(--space-4));
    z-index: -1;
    background-color: var(--color-semantic-fill-strong);
    opacity: 0;
    transition: opacity 0.3s ease-out;
    pointer-events: none;
  }

  &[data-highlighted]::before {
    opacity: 1;
  }
`;

/** 내 말풍선은 띠와 같은 색이라 띠만으로는 안 보인다. 강조하는 동안 말풍선 테두리도 그린다. */
export const highlightedBubbleOutline = css<{ $highlighted?: boolean }>`
  box-shadow: ${({ $highlighted }) =>
    $highlighted ? "0 0 0 var(--spacing-2px) var(--color-semantic-line-normal-strong)" : "none"};
  transition: box-shadow 0.3s ease-out;
`;
