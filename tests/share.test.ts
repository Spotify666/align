// Handing something out of the app always says what happened, on a device with a share sheet and on
// one without; closing the sheet is not a failure.
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText, shareFile, shareOrCopy } from "@/lib/share";

const on = (navigator: object) => vi.stubGlobal("navigator", navigator);
const closed = () => Promise.reject(Object.assign(new Error("closed"), { name: "AbortError" }));
const refuses = () => Promise.reject(new Error("not here"));
afterEach(() => vi.unstubAllGlobals());

describe("words", () => {
  const said = { title: "Aline", text: "Join my squad", url: "https://example.com/x" };
  it("go through the share sheet where there is one", async () => {
    const share = vi.fn(async () => undefined);
    on({ share });
    expect(await shareOrCopy(said)).toBe("shared");
    expect(share).toHaveBeenCalledWith(said);
  });
  it("closing it is said as closed, and nothing is copied behind their back", async () => {
    const writeText = vi.fn(async () => undefined);
    on({ share: closed, clipboard: { writeText } });
    expect(await shareOrCopy(said)).toBe("closed");
    expect(writeText).not.toHaveBeenCalled();
  });
  it("are copied where there is no sheet, or where it refuses", async () => {
    const writeText = vi.fn(async () => undefined);
    on({ clipboard: { writeText } });
    expect(await shareOrCopy(said)).toBe("copied");
    on({ share: refuses, clipboard: { writeText } });
    expect(await shareOrCopy(said)).toBe("copied");
    expect(writeText).toHaveBeenLastCalledWith("Join my squad\nhttps://example.com/x");
  });
  it("a browser that lets neither says so", async () => {
    on({ clipboard: { writeText: refuses } });
    expect(await copyText("x")).toBe("failed");
    on({});
    expect(await shareOrCopy(said)).toBe("failed");
  });
});

describe("a picture", () => {
  const file = new File(["x"], "aline.png", { type: "image/png" });
  it("goes alone: no words, no address beside it", async () => {
    const share = vi.fn(async () => undefined);
    on({ share });
    expect(await shareFile(file)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ files: [file] });
  });
  it("closing the sheet is closed; anything else is a failure to say", async () => {
    on({ share: closed });
    expect(await shareFile(file)).toBe("closed");
    on({ share: refuses });
    expect(await shareFile(file)).toBe("failed");
    on({});
    expect(await shareFile(file)).toBe("failed");
  });
});
