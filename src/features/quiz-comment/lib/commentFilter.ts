import { containsRiskyLink, FORBIDDEN_WORDS } from "@/features/chat/lib/chatSafety";

/**
 * 휴대폰 번호. 숫자 사이의 공백·하이픈·점·괄호를 지운 뒤 본다(`010 1234 5678`, `010.1234.5678`).
 * +82 로 시작하는 국제 표기도 잡는다.
 */
const PHONE_PATTERN = /(\+?82|0)1[016789]\d{7,8}/;
const PHONE_SEPARATORS = /[\s.\-()]/g;

/** 인스타그램식 아이디(`@ditto_pics`). 메일 주소의 @ 는 URL 규칙이 먼저 잡는다. */
const HANDLE_PATTERN = /(^|[^a-zA-Z0-9._])@[a-zA-Z0-9._]{2,}/;

/** 금칙어를 품은 일상어. 이 낱말 안의 금칙어는 세지 않는다. */
const EVERYDAY_WORDS = ["새끼손가락", "새끼발가락", "정액제", "정액권", "호로록", "애자일", "고환율", "난자완스"];

/**
 * 댓글로 남길 수 없는 내용인가. 금칙어·연락처(휴대폰 번호, @아이디)·링크를 막는다(기획 IMP-4 QC-02).
 * 서버는 거르지 않는다(서버 ADR 0068). 채팅은 링크를 경고만 하지만 댓글은 모르는 사람끼리 보는 곳이라 막는다.
 */
export function containsBlockedCommentContent(content: string): boolean {
  return (
    containsForbiddenCommentWord(content) ||
    containsRiskyLink(content) ||
    PHONE_PATTERN.test(content.replace(PHONE_SEPARATORS, "")) ||
    HANDLE_PATTERN.test(content)
  );
}

/**
 * 채팅(containsForbiddenWord)은 공백을 모두 지우고 찾은 뒤 한 번 더 묻지만, 댓글은 바로 막는다.
 * 그래서 낱말 경계를 넘어 찾지 않는다("다시 발표" 의 시발, "난 자고" 의 난자).
 * 띄어 써서 피하는 것("시 발", "미친 년")은 붙인 결과가 금칙어와 똑같을 때만 막는다.
 */
function containsForbiddenCommentWord(content: string): boolean {
  const spaced = content.toLowerCase().replace(/\s+/g, " ").trim();
  const words = EVERYDAY_WORDS.reduce((text, word) => text.replaceAll(word, " "), spaced)
    .split(" ")
    .filter(Boolean);
  const forbiddenWords = FORBIDDEN_WORDS.map((word) => word.toLowerCase());
  const exactForbidden = new Set(forbiddenWords);

  return (
    forbiddenWords.some((target) =>
      target.includes(" ") ? spaced.includes(target) : words.some((word) => word.includes(target)),
    ) ||
    singleLetterRuns(words).some((run) => exactForbidden.has(run)) ||
    adjacentPairs(words).some((pair) => exactForbidden.has(pair))
  );
}

/** ["몇", "시", "불", "꺼요"] → ["몇시불"]. 이어지는 한 글자 낱말 묶음. */
function singleLetterRuns(words: string[]): string[] {
  const runs: string[] = [];
  let run = "";
  for (const word of [...words, ""]) {
    if (Array.from(word).length === 1) {
      run += word;
      continue;
    }
    if (Array.from(run).length > 1) runs.push(run);
    run = "";
  }
  return runs;
}

/** ["미친", "년", "같아"] → ["미친년", "년같아"]. 둘 다 한 글자인 쌍은 묶음 쪽에서 본다. */
function adjacentPairs(words: string[]): string[] {
  return words
    .slice(1)
    .map((word, index) => [words[index], word])
    .filter(([first, second]) => Array.from(first).length > 1 || Array.from(second).length > 1)
    .map(([first, second]) => first + second);
}
