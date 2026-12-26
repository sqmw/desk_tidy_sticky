import { createBlockId } from './document.js';

/**
 * Notion-style block model: one block per line-level unit, inline content
 * stored as inline Markdown, rendered WYSIWYG by the editor component.
 * This replaces the failed single-active-block source editor model where a
 * whole Markdown section was one textarea. Markdown remains the storage /
 * interchange format: parse on load, serialize on commit.
 *
 * @typedef {'paragraph'|'heading'|'bullet'|'numbered'|'todo'|'quote'|'code'|'divider'|'callout'|'raw'} BlockType
 * @typedef {{ id: string, type: BlockType, text: string, level?: number,
 *   indent?: number, checked?: boolean, language?: string }} Block
 */

export const BLOCK_TYPES = ['paragraph', 'heading', 'bullet', 'numbered', 'todo', 'quote', 'code', 'divider', 'callout'];
const LIST_TYPES = new Set(['bullet', 'numbered', 'todo']);

/** @param {BlockType} type @param {string} [text] @param {Partial<Block>} [props] @returns {Block} */
export function createBlock(type = 'paragraph', text = '', props = {}) {
  /** @type {Block} */
  const block = { id: createBlockId(), type, text, ...props };
  if (type === 'heading') block.level = Math.min(3, Math.max(1, props.level || 1));
  if (LIST_TYPES.has(type)) block.indent = Math.min(5, Math.max(0, props.indent || 0));
  if (type === 'todo') block.checked = !!props.checked;
  if (type === 'code') block.language = props.language || '';
  return block;
}

/** @param {string} line */
const indentOf = line => Math.min(5, Math.floor((line.match(/^ */)?.[0].length || 0) / 2));

/**
 * Parse Markdown into blocks. Anything unrecognized that could lose
 * information (markdown tables, HTML blocks) becomes a `raw` block whose
 * text is the verbatim source, so round-tripping never silently drops it.
 * @param {string} markdown @returns {Block[]}
 */
export function parseBlocks(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  /** @type {Block[]} */
  const blocks = [];
  let i = 0;
  let blankRun = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      blankRun += 1;
      i += 1;
      continue;
    }
    if (blankRun > 0) {
      // Preserve explicit empty paragraphs serialized as extra blank lines while
      // keeping standard single blank-line separators and single POSIX newlines clean.
      const emptyCount = blocks.length === 0 ? Math.floor(blankRun / 2) : Math.floor((blankRun - 1) / 2);
      for (let e = 0; e < emptyCount; e += 1) blocks.push(createBlock('paragraph', ''));
      blankRun = 0;
    }
    const fence = line.match(/^```(\S*)\s*$/);
    if (fence) {
      const body = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) { body.push(lines[i]); i += 1; }
      i += 1;
      blocks.push(createBlock('code', body.join('\n'), { language: fence[1] }));
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) { blocks.push(createBlock('heading', heading[2], { level: heading[1].length })); i += 1; continue; }
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) { blocks.push(createBlock('divider', '')); i += 1; continue; }
    const todo = line.match(/^(\s*)[-*+]\s+\[( |x|X)\]\s+(.*)$/);
    if (todo) { blocks.push(createBlock('todo', todo[3], { indent: indentOf(line), checked: todo[2].toLowerCase() === 'x' })); i += 1; continue; }
    const bullet = line.match(/^(\s*)[-*+]\s+(.*)$/);
    if (bullet) { blocks.push(createBlock('bullet', bullet[2], { indent: indentOf(line) })); i += 1; continue; }
    const numbered = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
    if (numbered) { blocks.push(createBlock('numbered', numbered[2], { indent: indentOf(line) })); i += 1; continue; }
    if (/^>\s?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.test(line)) {
      const body = [line.replace(/^>\s?\[!\w+\]\s*/i, '')];
      i += 1;
      while (i < lines.length && /^>/.test(lines[i])) { body.push(lines[i].replace(/^>\s?/, '')); i += 1; }
      blocks.push(createBlock('callout', body.filter(Boolean).join('\n')));
      continue;
    }
    if (/^>/.test(line)) {
      const body = [];
      while (i < lines.length && /^>/.test(lines[i])) { body.push(lines[i].replace(/^>\s?/, '')); i += 1; }
      blocks.push(createBlock('quote', body.join('\n')));
      continue;
    }
    const isRawHtmlLine = (/** @type {string} */ l) =>
      /^\s*</.test(l) && !/^\s*<(?:span(?:\s|>)|u>|del>|s>|strike>|strong>|em>|code>|a\s)/i.test(l);
    if (/^\s*\|.*\|\s*$/.test(line) || isRawHtmlLine(line)) {
      const body = [];
      while (i < lines.length && lines[i].trim() && (/^\s*\|/.test(lines[i]) || isRawHtmlLine(lines[i]) || body.length && /^\s*\|/.test(body[0]))) {
        body.push(lines[i]); i += 1;
        if (!/^\s*\|/.test(body[0])) break;
      }
      blocks.push(createBlock('raw', body.join('\n')));
      continue;
    }
    const body = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>\s?|\s*[-*+]\s|\s*\d+[.)]\s|\s*(---|\*\*\*)\s*$)/.test(lines[i])) {
      body.push(lines[i]); i += 1;
    }
    blocks.push(createBlock('paragraph', body.join('\n')));
  }
  if (blankRun > 0) {
    const emptyCount = blocks.length === 0 ? Math.max(1, Math.floor((blankRun + 1) / 2)) : Math.floor(blankRun / 2);
    for (let e = 0; e < emptyCount; e += 1) blocks.push(createBlock('paragraph', ''));
  }
  return blocks.length ? blocks : [createBlock('paragraph', '')];
}

/** @param {Block} block @param {number} number */
function serializeBlock(block, number) {
  const pad = '  '.repeat(block.indent || 0);
  switch (block.type) {
    case 'heading': return `${'#'.repeat(block.level || 1)} ${block.text}`;
    case 'bullet': return `${pad}- ${block.text}`;
    case 'numbered': return `${pad}${number}. ${block.text}`;
    case 'todo': return `${pad}- [${block.checked ? 'x' : ' '}] ${block.text}`;
    case 'quote': return block.text.split('\n').map(l => `> ${l}`).join('\n');
    case 'callout': return `> [!NOTE]\n${block.text.split('\n').map(l => `> ${l}`).join('\n')}`;
    case 'code': return `\`\`\`${block.language || ''}\n${block.text}\n\`\`\``;
    case 'divider': return '---';
    case 'raw': return block.text;
    default: return block.text;
  }
}

/**
 * Serialize blocks to Markdown. List items stay consecutive; everything else
 * is separated by a blank line. Numbered items renumber per indent run.
 * @param {Block[]} blocks @returns {string}
 */
export function serializeBlocks(blocks) {
  const out = [];
  const counters = new Map();
  let previous = null;
  for (const block of blocks) {
    if (block.type === 'numbered') {
      const key = block.indent || 0;
      counters.set(key, (counters.get(key) || 0) + 1);
      for (const k of [...counters.keys()]) if (k > key) counters.delete(k);
    } else if (!LIST_TYPES.has(block.type)) counters.clear();
    const bothList = previous && previous.type === block.type && LIST_TYPES.has(block.type);
    if (previous && !bothList) out.push('');
    out.push(serializeBlock(block, counters.get(block.indent || 0) || 1));
    previous = block;
  }
  return out.join('\n');
}

/** @param {Block[]} blocks @param {string} id */
function indexOf(blocks, id) {
  const index = blocks.findIndex(block => block.id === id);
  if (index < 0) throw new Error('区块不存在，操作未应用。');
  return index;
}
/** @param {Block[]} blocks @returns {Block[]} */
const clone = blocks => blocks.map(block => ({ ...block }));

/**
 * Enter: split a block at the caret. Lists/quotes continue their type,
 * headings and callouts fall back to paragraph, an empty list item exits
 * the list instead of creating another empty item (Notion behavior).
 * @param {Block[]} blocks @param {string} id
 * @param {string} before inline markdown before caret
 * @param {string} after inline markdown after caret
 * @returns {{ blocks: Block[], focusId: string }}
 */
export function splitBlock(blocks, id, before, after) {
  const index = indexOf(blocks, id);
  const next = clone(blocks);
  const block = next[index];
  if (LIST_TYPES.has(block.type) && !before && !after) {
    next[index] = createBlock('paragraph', '', { id: block.id });
    return { blocks: next, focusId: block.id };
  }
  block.text = before;
  const type = LIST_TYPES.has(block.type) || block.type === 'quote' ? block.type : 'paragraph';
  const created = createBlock(type, after, { indent: block.indent || 0 });
  next.splice(index + 1, 0, created);
  return { blocks: next, focusId: created.id };
}

/**
 * Backspace at block start: first press demotes a styled block to paragraph
 * (Notion), otherwise merges into the previous text block or safely removes
 * an empty paragraph below code/raw/divider without destroying user content.
 * @param {Block[]} blocks @param {string} id
 * @returns {{ blocks: Block[], focusId: string, caretText: string } | null}
 */
export function mergeBlockBackward(blocks, id) {
  const index = indexOf(blocks, id);
  const next = clone(blocks);
  const block = next[index];
  if (block.type !== 'paragraph' && block.type !== 'raw') {
    next[index] = createBlock('paragraph', block.text, { id: block.id });
    return { blocks: next, focusId: block.id, caretText: '' };
  }
  if (index === 0) return null;
  const previous = next[index - 1];
  if (previous.type === 'divider') {
    if (block.text === '') {
      next.splice(index, 1);
      return { blocks: next, focusId: previous.id, caretText: '' };
    }
    next.splice(index - 1, 1);
    return { blocks: next, focusId: block.id, caretText: '' };
  }
  if (previous.type === 'code' || previous.type === 'raw') {
    if (block.text === '') {
      next.splice(index, 1);
      return { blocks: next, focusId: previous.id, caretText: previous.type === 'code' ? previous.text : '' };
    }
    return null;
  }
  const caretText = previous.text;
  previous.text = previous.text + block.text;
  next.splice(index, 1);
  return { blocks: next, focusId: previous.id, caretText };
}

/**
 * Merge two adjacent Markdown sections when the user presses Backspace at the
 * start of the lower section, delegating to `mergeBlockBackward` so intra- and
 * cross-section semantics stay identical.
 * @param {Block[]} previousBlocks
 * @param {Block[]} currentBlocks
 * @returns {{ blocks: Block[], markdown: string, focusIndex: number, caretText: string, toEnd: boolean } | null}
 */
export function mergeMarkdownSectionsBackward(previousBlocks, currentBlocks) {
  if (!previousBlocks.length || !currentBlocks.length) return null;
  const usedIds = new Set(previousBlocks.map(b => b.id));
  const safePrev = clone(previousBlocks);
  const safeCurrent = currentBlocks.map(b => ({
    ...b,
    id: usedIds.has(b.id) ? createBlockId() : b.id,
  }));
  const firstCurrent = safeCurrent[0];
  const combined = [...safePrev, ...safeCurrent];
  const merged = mergeBlockBackward(combined, firstCurrent.id);
  if (!merged) return null;
  const focusIndex = merged.blocks.findIndex(b => b.id === merged.focusId);
  const target = merged.blocks[focusIndex];
  const toEnd = merged.focusId !== firstCurrent.id && (firstCurrent.text === '' || target?.type === 'code');
  return {
    blocks: merged.blocks,
    markdown: serializeBlocks(merged.blocks),
    focusIndex: Math.max(0, focusIndex),
    caretText: merged.caretText,
    toEnd,
  };
}

/**
 * Turn into: change block type keeping inline content.
 * @param {Block[]} blocks @param {string} id @param {BlockType} type @param {object} [props]
 */
export function convertBlock(blocks, id, type, props = {}) {
  if (!BLOCK_TYPES.includes(type)) throw new Error('不支持的区块类型。');
  const next = clone(blocks);
  const block = next[indexOf(next, id)];
  const converted = createBlock(type, type === 'divider' ? '' : block.text, {
    ...props, indent: block.indent || 0, checked: block.checked,
  });
  converted.id = block.id;
  next[indexOf(next, id)] = converted;
  return next;
}

/** Tab / Shift+Tab on list blocks. @param {Block[]} blocks @param {string} id @param {number} delta */
export function indentBlock(blocks, id, delta) {
  const next = clone(blocks);
  const block = next[indexOf(next, id)];
  if (!LIST_TYPES.has(block.type)) return next;
  block.indent = Math.min(5, Math.max(0, (block.indent || 0) + delta));
  return next;
}

/** @param {Block[]} blocks @param {string} id @param {string} text */
export function setBlockText(blocks, id, text) {
  const next = clone(blocks);
  next[indexOf(next, id)].text = text;
  return next;
}

/** @param {Block[]} blocks @param {string} id */
export function toggleTodoBlock(blocks, id) {
  const next = clone(blocks);
  const block = next[indexOf(next, id)];
  if (block.type === 'todo') block.checked = !block.checked;
  return next;
}

/**
 * Atomically move a set of blocks (preserving their relative document order)
 * before or after `targetId`. Returns the input array unchanged if `targetId`
 * is inside `ids` (self-drop no-op) or if the order would not change.
 * @param {Block[]} blocks @param {string[]} ids @param {string} targetId @param {boolean} after @returns {Block[]}
 */
export function moveBlocks(blocks, ids, targetId, after) {
  if (!ids.length) return blocks;
  const idSet = new Set(ids);
  if (idSet.has(targetId)) return blocks;
  const moving = blocks.filter(b => idSet.has(b.id));
  if (!moving.length) return blocks;
  const without = blocks.filter(b => !idSet.has(b.id));
  const rawIdx = without.findIndex(b => b.id === targetId);
  if (rawIdx < 0) return blocks;
  const targetIndex = after ? rawIdx + 1 : rawIdx;
  const next = [...without.slice(0, targetIndex), ...moving, ...without.slice(targetIndex)];
  if (next.length === blocks.length && next.every((b, idx) => b.id === blocks[idx].id)) return blocks;
  return clone(next);
}

/**
 * Shift a set of blocks up (`delta = -1`) or down (`delta = 1`) as a contiguous
 * or relative group by one position. Returns original array if already at edge.
 * @param {Block[]} blocks @param {string[]} ids @param {-1 | 1} delta @returns {Block[]}
 */
export function shiftBlocks(blocks, ids, delta) {
  if (!ids.length) return blocks;
  const idSet = new Set(ids);
  const indices = [];
  for (let i = 0; i < blocks.length; i++) if (idSet.has(blocks[i].id)) indices.push(i);
  if (!indices.length) return blocks;
  if (delta < 0) {
    const first = indices[0];
    if (first <= 0) return blocks;
    return moveBlocks(blocks, ids, blocks[first - 1].id, false);
  }
  const last = indices[indices.length - 1];
  if (last >= blocks.length - 1) return blocks;
  return moveBlocks(blocks, ids, blocks[last + 1].id, true);
}

/**
 * Batch convert multiple blocks to a new type, preserving inline text, indent, and identity.
 * Raw blocks are skipped safely so opaque source is never destroyed.
 * @param {Block[]} blocks @param {string[]} ids @param {BlockType} type @param {object} [props] @returns {Block[]}
 */
export function convertBlocks(blocks, ids, type, props = {}) {
  if (!BLOCK_TYPES.includes(type)) throw new Error('不支持的区块类型。');
  const idSet = new Set(ids);
  return blocks.map(block => {
    if (!idSet.has(block.id) || block.type === 'raw') return { ...block };
    const converted = createBlock(type, type === 'divider' ? '' : block.text, {
      ...props, indent: block.indent || 0, checked: block.checked,
    });
    converted.id = block.id;
    return converted;
  });
}

/**
 * Batch indent/outdent all list-type blocks in `ids`, clamped to [0, 5].
 * @param {Block[]} blocks @param {string[]} ids @param {number} delta @returns {Block[]}
 */
export function indentBlocks(blocks, ids, delta) {
  const idSet = new Set(ids);
  return blocks.map(block => {
    if (!idSet.has(block.id) || !LIST_TYPES.has(block.type)) return { ...block };
    return { ...block, indent: Math.min(5, Math.max(0, (block.indent || 0) + delta)) };
  });
}

/**
 * Batch set completion state on all `todo` blocks in `ids`.
 * @param {Block[]} blocks @param {string[]} ids @param {boolean} checked @returns {Block[]}
 */
export function setTodosChecked(blocks, ids, checked) {
  const idSet = new Set(ids);
  return blocks.map(block => (idSet.has(block.id) && block.type === 'todo' ? { ...block, checked: !!checked } : { ...block }));
}

/**
 * Find the maximal contiguous run of blocks sharing the same `type` as `id`.
 * Used to offer 1-click "select contiguous todos / list / quotes" group actions.
 * @param {Block[]} blocks @param {string} id @returns {string[]}
 */
export function findContiguousSameTypeRun(blocks, id) {
  const idx = blocks.findIndex(b => b.id === id);
  if (idx < 0) return [];
  const type = blocks[idx].type;
  let start = idx;
  let end = idx;
  while (start > 0 && blocks[start - 1].type === type) start -= 1;
  while (end < blocks.length - 1 && blocks[end + 1].type === type) end += 1;
  return blocks.slice(start, end + 1).map(b => b.id);
}

/**
 * Markdown shortcut at the start of a paragraph, triggered by the space
 * (or, for divider/code, by Enter). Returns the conversion or null.
 * @param {string} text plain text of the block so far
 * @returns {{ type: BlockType, props: object, rest: string } | null}
 */
export function markdownShortcut(text) {
  /** @type {Array<[RegExp, (m: RegExpMatchArray) => { type: BlockType, props: object, rest: string }]>} */
  const rules = [
    [/^(#{1,3})\s$/, m => ({ type: 'heading', props: { level: m[1].length }, rest: '' })],
    [/^[-*+]\s$/, () => ({ type: 'bullet', props: {}, rest: '' })],
    [/^\d+[.)]\s$/, () => ({ type: 'numbered', props: {}, rest: '' })],
    [/^[-*+]\s\[( |x|X)\]\s$/, m => ({ type: 'todo', props: { checked: m[1].toLowerCase() === 'x' }, rest: '' })],
    [/^>\s$/, () => ({ type: 'quote', props: {}, rest: '' })],
    [/^---$/, () => ({ type: 'divider', props: {}, rest: '' })],
    [/^```(\S*)$/, m => ({ type: 'code', props: { language: m[1] }, rest: '' })],
  ];
  for (const [pattern, make] of rules) {
    const match = text.match(pattern);
    if (match) return make(match);
  }
  return null;
}
