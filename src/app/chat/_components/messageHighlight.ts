import { css } from "styled-components";

/**
 * 인용을 눌러 건너뛴 원문 줄을 잠깐 칠한다. 목록 좌우 여백(space-4)까지 띠로 넓혀 말풍선 모양과
 * 상관없이 한 줄로 보이게 한다. 줄 레이아웃은 건드리지 않도록 가상 요소로 그린다.
 */
export const messageHighlight = css<{ $highlighted?: boolean }>`
  position: relative;
  isolation: isolate;

  &::before {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--space-1)) calc(-1 * var(--space-4));
    z-index: -1;
    background-color: var(--color-semantic-fill-strong);
    opacity: ${({ $highlighted }) => ($highlighted ? 1 : 0)};
    transition: opacity 0.3s ease-out;
    pointer-events: none;
  }
`;
