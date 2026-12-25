// Handing something out of the app: a file to keep, or words to another app through the device's
// own share sheet where there is one (iPhone, Android, Mac, Windows) and the clipboard where
// there isn't. Always says what happened, so the button can too; closing the share sheet is not
// a failure.

export type Shared = "shared" | "copied" | "closed" | "failed";

export async function copyText(text: string): Promise<Shared> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

export async function shareOrCopy(data: { title?: string; text: string; url?: string }): Promise<Shared> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(data);
      return "shared";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return "closed";
      // Some browsers have the function and refuse to use it here: the clipboard still works.
    }
  }
  return copyText([data.text, data.url].filter(Boolean).join("\n"));
}

/** Hands a file made on this device to the device's own share sheet. Ask `navigator.canShare({ files })` first. */
export async function shareFile(file: File): Promise<Shared> {
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (e) {
    return (e as DOMException)?.name === "AbortError" ? "closed" : "failed";
  }
}

/** Hands a file made on this device to the browser to keep. */
export function saveFile({ name, blob }: { name: string; blob: Blob }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
