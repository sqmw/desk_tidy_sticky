/** Svelte action: grow with content and width without changing caret or draft.
 * @param {HTMLTextAreaElement} element @param {string | null} content
 */
export function autosizeTextarea(element, content) {
  let enabled = content !== null;
  let width = -1;
  function resize() {
    if (!enabled) return;
    element.style.height = '0px';
    element.style.height = `${element.scrollHeight}px`;
  }
  const observer = new ResizeObserver(entries => {
    const next = entries[0]?.contentRect.width;
    if (next !== width) { width = next; resize(); }
  });
  observer.observe(element); resize();
  return {
    /** @param {string | null} next */
    update(next) { enabled = next !== null; if (enabled) resize(); else element.style.removeProperty('height'); },
    destroy() { observer.disconnect(); },
  };
}
