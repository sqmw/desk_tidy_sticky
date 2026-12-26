// Multi-instance-safe CSS Custom Highlight manager for active link target previews.
// Keyed by per-instance owner token so one BlockEditor dismissing/destroying never
// erases another editor's or section's highlight.

const HIGHLIGHT_NAME = 'desk-tidy-link-target';

/** @type {Map<symbol, Range>} */
const activeRanges = new Map();

function syncRegistry() {
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') return;
  try {
    const highlights = /** @type {any} */ (CSS).highlights;
    if (!activeRanges.size) {
      highlights.delete(HIGHLIGHT_NAME);
      return;
    }
    highlights.set(HIGHLIGHT_NAME, new Highlight(...activeRanges.values()));
  } catch {
    /* ignore unsupported browser highlight states */
  }
}

/**
 * @param {symbol} owner
 * @param {Range} range
 */
export function setInstanceLinkHighlight(owner, range) {
  activeRanges.set(owner, range.cloneRange());
  syncRegistry();
}

/** @param {symbol} owner */
export function clearInstanceLinkHighlight(owner) {
  if (!activeRanges.delete(owner)) return;
  syncRegistry();
}
