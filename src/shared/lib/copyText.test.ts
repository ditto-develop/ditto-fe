import { afterEach, describe, expect, it, vi } from "vitest";

import { copyText } from "@/shared/lib/copyText";

function stubDocument(execCommandResult: boolean) {
  const textarea = {
    value: "",
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    focus: vi.fn(),
    select: vi.fn(),
    setSelectionRange: vi.fn(),
    remove: vi.fn(),
  };
  const previousFocus = { focus: vi.fn() };
  const document = {
    activeElement: previousFocus,
    createElement: vi.fn(() => textarea),
    body: { appendChild: vi.fn() },
    execCommand: vi.fn(() => execCommandResult),
  };
  vi.stubGlobal("document", document);
  return { document, textarea, previousFocus };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("copyText", () => {
  it("Clipboard API 가 되면 그걸 쓴다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { document } = stubDocument(true);

    expect(await copyText("안녕")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("안녕");
    expect(document.execCommand).not.toHaveBeenCalled();
  });

  it("Clipboard API 가 없으면 기다리지 않고 바로 숨긴 textarea 로 복사한다", () => {
    vi.stubGlobal("navigator", {});
    const { document, textarea, previousFocus } = stubDocument(true);

    void copyText("안녕");

    // 사용자 동작이 살아 있는 동안(같은 틱) 복사가 끝나야 Safari 가 막지 않는다.
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(textarea.value).toBe("안녕");
    expect(textarea.style).toMatchObject({ position: "fixed", top: "0", left: "0", fontSize: "12pt" });
    expect(textarea.setSelectionRange).toHaveBeenCalledWith(0, 2);
    expect(textarea.remove).toHaveBeenCalled();
    expect(previousFocus.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("writeText 가 거절되면 대체 복사를 한 번 더 시도한다", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    const { document } = stubDocument(true);

    expect(await copyText("안녕")).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith("copy");
  });

  it("둘 다 실패하면 false", async () => {
    vi.stubGlobal("navigator", {});
    stubDocument(false);

    expect(await copyText("안녕")).toBe(false);
  });
});
