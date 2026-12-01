import { afterEach, describe, expect, it, vi } from "vitest";

import { copyText } from "@/shared/lib/copyText";

function stubDocument(execCommandResult: boolean) {
  const textarea = {
    value: "",
    style: {},
    setAttribute: vi.fn(),
    select: vi.fn(),
    remove: vi.fn(),
  };
  const document = {
    createElement: vi.fn(() => textarea),
    body: { appendChild: vi.fn() },
    execCommand: vi.fn(() => execCommandResult),
  };
  vi.stubGlobal("document", document);
  return { document, textarea };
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

  it("Clipboard API 가 막히면 숨긴 textarea 로 한 번 더 복사한다", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    const { document, textarea } = stubDocument(true);

    expect(await copyText("안녕")).toBe(true);
    expect(textarea.value).toBe("안녕");
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(textarea.remove).toHaveBeenCalled();
  });

  it("Clipboard API 가 없고 대체 경로도 실패하면 false", async () => {
    vi.stubGlobal("navigator", {});
    stubDocument(false);

    expect(await copyText("안녕")).toBe(false);
  });
});
