import { containsForbiddenWord, containsRiskyLink } from "@/features/chat/lib/chatSafety";

/**
 * 휴대폰 번호. 숫자 사이의 공백·하이픈·점·괄호를 지운 뒤 본다(`010 1234 5678`, `010.1234.5678`).
 * +82 로 시작하는 국제 표기도 잡는다.
 */
const PHONE_PATTERN = /(\+?82|0)1[016789]\d{7,8}/;
const PHONE_SEPARATORS = /[\s.\-()]/g;

/** 인스타그램식 아이디(`@ditto_pics`). 메일 주소의 @ 는 URL 규칙이 먼저 잡는다. */
const HANDLE_PATTERN = /(^|[^a-zA-Z0-9._])@[a-zA-Z0-9._]{2,}/;

/**
 * 댓글로 남길 수 없는 내용인가. 금칙어·연락처(휴대폰 번호, @아이디)·링크를 막는다(기획 IMP-4 QC-02).
 * 서버는 거르지 않는다(서버 ADR 0068). 채팅은 링크를 경고만 하지만 댓글은 모르는 사람끼리 보는 곳이라 막는다.
 */
export function containsBlockedCommentContent(content: string): boolean {
  return (
    containsForbiddenWord(content) ||
    containsRiskyLink(content) ||
    PHONE_PATTERN.test(content.replace(PHONE_SEPARATORS, "")) ||
    HANDLE_PATTERN.test(content)
  );
}
