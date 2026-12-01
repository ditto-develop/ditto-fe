/** 누른 채 이만큼 넘게 움직이면 길게 누르기를 취소하고, 밀기 방향을 정한다. 두 제스처가 같은 값을 써야 서로 겹치지 않는다. */
export const GESTURE_SLOP_PX = 10;

export function hasMovedBeyondSlop(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > GESTURE_SLOP_PX;
}
