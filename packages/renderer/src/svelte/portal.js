// Lightweight SSR-safe body portal action so `position: fixed` floating overlays
// never misalign inside host modals/drawers using CSS `transform`, `filter`, or `contain`.
import { themeToCssVars, themeToDataAttrs } from '../theme.js';

/**
 * @typedef {{ theme?: import('../theme.js').RendererTheme | null; enabled?: boolean }} PortalParams
 */

/**
 * @param {HTMLElement} node
 * @param {PortalParams} [params]
 */
export function portal(node, params = {}) {
  if (typeof document === 'undefined' || !document.body) {
    return { update() {}, destroy() {} };
  }

  /** @type {string[]} */
  let appliedVars = [];
  /** @type {string[]} */
  let appliedAttrs = [];
  let mounted = false;

  /** @param {PortalParams} [next] */
  function syncTheme(next = {}) {
    for (const key of appliedVars) node.style.removeProperty(key);
    for (const attr of appliedAttrs) node.removeAttribute(attr);
    appliedVars = [];
    appliedAttrs = [];

    const theme = next?.theme ?? null;
    if (!theme) return;
    const vars = themeToCssVars(theme);
    for (const [key, val] of Object.entries(vars)) {
      node.style.setProperty(key, val);
      appliedVars.push(key);
    }
    const attrs = themeToDataAttrs(theme);
    for (const [attr, val] of Object.entries(attrs)) {
      node.setAttribute(attr, val);
      appliedAttrs.push(attr);
    }
  }

  /** @param {PortalParams} [next] */
  function mount(next = {}) {
    if (next?.enabled === false) return;
    if (!mounted && node.parentNode !== document.body) {
      document.body.appendChild(node);
      mounted = true;
    }
    syncTheme(next);
  }

  mount(params);

  return {
    /** @param {PortalParams} [next] */
    update(next = {}) {
      if (next?.enabled === false) return;
      mount(next);
    },
    destroy() {
      for (const key of appliedVars) node.style.removeProperty(key);
      for (const attr of appliedAttrs) node.removeAttribute(attr);
      appliedVars = [];
      appliedAttrs = [];
      if (mounted && node.parentNode === document.body) {
        document.body.removeChild(node);
      }
      mounted = false;
    },
  };
}
