/**
 * 글을 클립보드에 넣는다. 성공하면 true. 사용자 동작(클릭) 안에서 불러야 한다.
 * Clipboard API 가 없으면 숨긴 textarea 와 execCommand("copy") 로 바로 복사한다. Safari 는 await 를 지나면
 * 사용자 동작으로 보지 않아서, writeText 가 거절된 뒤의 대체 복사는 될 때만 되는 마지막 시도다.
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return copyWithHiddenTextarea(text);
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyWithHiddenTextarea(text);
  }
}

/** iOS 는 12pt 보다 작은 입력칸에 포커스하면 화면을 확대하고, 화면 밖 요소는 선택하지 못한다. */
function copyWithHiddenTextarea(text: string): boolean {
  if (typeof document === "undefined") return false;

  const previousFocus = document.activeElement as HTMLElement | null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  Object.assign(textarea.style, {
    position: "fixed",
    top: "0",
    left: "0",
    opacity: "0",
    fontSize: "12pt",
  });
  document.body.appendChild(textarea);
  textarea.focus({ preventScroll: true });
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}
