/**
 * focusAnchor — scroll a target element into view and flash a transient amber highlight
 * ring on it. Used by the "Needs attention" lists to take the user to the widget where
 * they can actually act (a stop's card in the status board, an account's history card).
 */

const HIGHLIGHT_CLASSES = ['ring-2', 'ring-amber-400', 'ring-offset-2', 'rounded-lg'];
const HIGHLIGHT_MS = 2000;

export function anchorIdForStop(orderId: string): string {
  return `stop-${orderId}`;
}

export function anchorIdForAccount(storeAccount: string): string {
  // Store names contain spaces (invalid in ids) — encode for a stable, collision-free id.
  return `account-${encodeURIComponent(storeAccount)}`;
}

export function focusAnchor(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;

  el.scrollIntoView({ behavior: 'smooth', block: 'center' });

  el.classList.add(...HIGHLIGHT_CLASSES);
  window.setTimeout(() => {
    el.classList.remove(...HIGHLIGHT_CLASSES);
  }, HIGHLIGHT_MS);
}
