/**
 * Every copy button in the app calls `navigator.clipboard.writeText`. Embedded browsers and some
 * privacy settings refuse it, which left the buttons doing nothing. This retries through the older
 * selection-based copy, which those environments still allow from a click.
 */
export function copyThroughSelection(text: string, doc: Document): boolean {
  const field = doc.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
  const focused = doc.activeElement as HTMLElement | null;
  doc.body.appendChild(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return doc.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    focused?.focus?.({ preventScroll: true });
  }
}

type ClipboardLike = { writeText?: (text: string) => Promise<void> };

export function installClipboardFallback(clipboard: ClipboardLike | undefined, doc: Document): void {
  const native = clipboard?.writeText;
  if (!clipboard || !native || (native as { xrogaFallback?: boolean }).xrogaFallback) return;
  const writeText = async (text: string) => {
    try {
      await native.call(clipboard, text);
    } catch (error) {
      if (!copyThroughSelection(text, doc)) throw error;
    }
  };
  (writeText as { xrogaFallback?: boolean }).xrogaFallback = true;
  try {
    Object.defineProperty(clipboard, 'writeText', { configurable: true, writable: true, value: writeText });
  } catch { /* A browser that will not allow it keeps its own behaviour. */ }
}
