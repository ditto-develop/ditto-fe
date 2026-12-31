import { useParams, usePathname } from "next/navigation";

const PLACEHOLDER = "placeholder";

/** 주소에서 동적 세그먼트 값을 읽는다. 주소에 없으면 `paramValue`를 그대로 쓴다. */
export function pickRouteParam(pathname: string, segment: string, paramValue: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const index = segments.indexOf(segment);
  const actual = index >= 0 ? segments[index + 1] : undefined;

  if (actual && actual !== PLACEHOLDER) return decodeURIComponent(actual);
  return paramValue;
}

/**
 * 정적 export는 동적 라우트를 placeholder 한 장으로만 만들어서 `useParams()`가 실제 값 대신
 * `"placeholder"`를 준다. 그래서 주소에서 값을 읽는다.
 *
 * `window.location`은 쓰지 않는다. Next는 새 화면을 그린 뒤에 주소를 바꾸므로 그리는 중에는
 * 이전 화면의 주소가 나온다.
 *
 * 쓰는 쪽은 이 값을 `key`로도 준다. 안 주면 1번 방에서 2번 방으로 옮길 때 같은 placeholder
 * 화면이라 이전 방의 상태가 남는다.
 *
 * @param segment 동적 세그먼트 바로 앞의 경로 조각. 예) `/profile/[id]` → `"profile"`
 */
export function useStaticRouteParam(segment: string, paramName: string): string {
  const pathname = usePathname();
  const params = useParams<Record<string, string>>();
  return pickRouteParam(pathname, segment, params[paramName]);
}
