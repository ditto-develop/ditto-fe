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

/**
 * 강조된 줄 안의 말풍선에 테두리를 그린다. 내 말풍선은 띠와 같은 색이라 띠만으로는 안 보여서
 * 1:1·그룹의 내 말풍선·상대 말풍선 모두에 건다.
 */
export const highlightedBubbleOutline = css`
  transition: box-shadow 0.3s ease-out;

  [data-highlighted] & {
    box-shadow: 0 0 0 var(--spacing-2px) var(--color-semantic-line-normal-strong);
  }
`;

/** 답장 사진 말풍선은 폭을 사진에 맞춘다. 인용 글이 말풍선을 넓히면 사진 옆이 빈다. */
export const imageReplyWidth = css<{ $isImageReply: boolean }>`
  ${({ $isImageReply }) => $isImageReply && "width: min-content;"}
`;
