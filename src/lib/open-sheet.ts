/**
 * Opens a sheet with the sheet itself focused, so a screen reader starts at its top and Tab goes to
 * its first control. Left alone, Safari picks the first link inside and draws a ring round it.
 */
export function openSheet(sheet: HTMLDialogElement | null): void {
  if (!sheet || sheet.open) return;
  sheet.tabIndex = -1;
  sheet.showModal();
  sheet.focus({ preventScroll: true });
}
