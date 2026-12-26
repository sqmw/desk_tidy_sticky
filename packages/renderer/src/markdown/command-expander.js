import {
  builtinLineCommandHandlers,
  builtinTextCommandHandlers,
} from "./commands/builtin-commands.js";

/**
 * @typedef {(text: string, ctx: { now: Date }) => string} NoteTextCommandHandler
 * @typedef {(line: string, ctx: { now: Date }) => string | string[] | null} NoteLineCommandHandler
 */

/**
 * Create an isolated command expander instance (safe for multi-tenant SSR and tests).
 * @param {{ textHandlers?: NoteTextCommandHandler[]; lineHandlers?: NoteLineCommandHandler[] }} [options]
 */
export function createCommandExpander(options = {}) {
  /** @type {NoteTextCommandHandler[]} */
  const textHandlers = [...(options.textHandlers ?? builtinTextCommandHandlers)];
  /** @type {NoteLineCommandHandler[]} */
  const lineHandlers = [...(options.lineHandlers ?? builtinLineCommandHandlers)];

  return {
    /** @param {NoteTextCommandHandler} handler */
    registerTextCommand(handler) {
      textHandlers.push(handler);
      return () => {
        const idx = textHandlers.indexOf(handler);
        if (idx >= 0) textHandlers.splice(idx, 1);
      };
    },
    /** @param {NoteLineCommandHandler} handler */
    registerLineCommand(handler) {
      lineHandlers.push(handler);
      return () => {
        const idx = lineHandlers.indexOf(handler);
        if (idx >= 0) lineHandlers.splice(idx, 1);
      };
    },
    /**
     * @param {string} text
     * @param {Date} [now]
     */
    expand(text, now = new Date()) {
      const ctx = { now };
      let expanded = String(text ?? "");
      for (const handler of textHandlers) {
        expanded = handler(expanded, ctx);
      }

      const lines = expanded.replaceAll("\r\n", "\n").split("\n");
      /** @type {string[]} */
      const output = [];
      for (const line of lines) {
        let transformed = null;
        for (const handler of lineHandlers) {
          const next = handler(line, ctx);
          if (next !== null) {
            transformed = next;
            break;
          }
        }
        if (Array.isArray(transformed)) {
          output.push(...transformed);
        } else if (typeof transformed === "string") {
          output.push(transformed);
        } else {
          output.push(line);
        }
      }
      return output.join("\n");
    },
  };
}

const defaultExpander = createCommandExpander();

/**
 * Register a custom text-level command handler on the shared default registry.
 * Prefer `createCommandExpander()` in multi-tenant / SSR environments.
 * @param {NoteTextCommandHandler} handler
 */
export function registerNoteTextCommand(handler) {
  return defaultExpander.registerTextCommand(handler);
}

/**
 * Register a custom line-level command handler on the shared default registry.
 * Prefer `createCommandExpander()` in multi-tenant / SSR environments.
 * @param {NoteLineCommandHandler} handler
 */
export function registerNoteLineCommand(handler) {
  return defaultExpander.registerLineCommand(handler);
}

/**
 * @param {string} text
 * @param {Date} [now]
 */
export function expandNoteCommands(text, now = new Date()) {
  return defaultExpander.expand(text, now);
}
