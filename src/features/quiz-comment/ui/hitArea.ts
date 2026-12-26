import { css } from "styled-components";

/** 보이는 크기는 그대로 두고 누르는 영역만 44px 안팎으로 넓힌다. 작은 글자 버튼·칩·아이콘 버튼용. */
export const minimumHitArea = css`
  position: relative;

  &::after {
    content: "";
    position: absolute;
    top: 50%;
    left: 50%;
    width: max(100%, 44px);
    height: max(100%, 44px);
    transform: translate(-50%, -50%);
  }
`;
