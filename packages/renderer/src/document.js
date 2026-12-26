import { validateTable } from './table/index.js';
import { validateMediaBlock } from './media/model.js';

export const DOCUMENT_FORMAT = 'folio-document';
// Read-only backward compatibility for historical documents persisted before the Folio rename.
const LEGACY_DOCUMENT_FORMATS = Object.freeze(['desk-tidy-renderer']);
export const DOCUMENT_VERSION = 1;
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENT_BLOCKS = 500;
export const TOGGLE_BLOCK_VERSION = 1;
export const MAX_TOGGLE_DEPTH = 6;
export const MAX_TOGGLE_TITLE_LENGTH = 500;

const TOGGLE_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/** @param {unknown} value */
const validId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);

/**
 * @typedef {{ id: string, type: 'markdown', text: string, [key: string]: any }} MarkdownSection
 * @typedef {{ id: string, type: 'table', version: number, columns: Array<any>, rows: Array<any>, headerRows: number, headerColumns: number, [key: string]: any }} TableBlock
 * @typedef {{ id: string, type: 'toggle', version: 1, title: string, collapsed: boolean, blocks: DocumentBlock[], [key: string]: any }} ToggleBlock
 * @typedef {{ id: string, type: string, [key: string]: any }} UnknownBlock
 * @typedef {MarkdownSection | TableBlock | import('./media/model.js').MediaBlock | ToggleBlock | UnknownBlock} DocumentBlock
 * @typedef {{ format: string, version: number, id: string, title: string, blocks: DocumentBlock[], [key: string]: any }} RendererDocument
 */

let sequence = 0;
/** @returns {string} */
export function createBlockId() {
  return globalThis.crypto?.randomUUID?.() ?? `block-${Date.now().toString(36)}-${(++sequence).toString(36)}`;
}

/** @param {string} [text] @returns {RendererDocument} */
export function createDocument(text = '') {
  return {
    format: DOCUMENT_FORMAT, version: DOCUMENT_VERSION, id: createBlockId(), title: '未命名文档',
    blocks: [{ id: createBlockId(), type: 'markdown', text }],
  };
}

/** Sanitize user/programmatic toggle title to a single clean line. @param {unknown} raw */
export function sanitizeToggleTitle(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .slice(0, MAX_TOGGLE_TITLE_LENGTH);
}

/** Create a recursive collapsible container block (`type: 'toggle'`).
 * Starts expanded with one empty markdown block by default unless explicit `blocks` are passed.
 * @param {{ id?: string, title?: string, collapsed?: boolean, blocks?: Array<any> }} [params]
 * @returns {ToggleBlock}
 */
export function createToggleBlock(params = {}) {
  const id = params.id ?? createBlockId();
  const title = sanitizeToggleTitle(params.title ?? '');
  const collapsed = Boolean(params.collapsed ?? false);
  const blocks = Array.isArray(params.blocks)
    ? params.blocks
    : [{ id: createBlockId(), type: 'markdown', text: '' }];
  return validateToggleBlock({
    id,
    type: 'toggle',
    version: TOGGLE_BLOCK_VERSION,
    title,
    collapsed,
    blocks,
  });
}

/** Count total blocks recursively across a block list.
 * @param {Array<any>} blocks @param {Set<object>} [visited] @returns {number}
 */
export function countDocumentBlocks(blocks, visited = new Set()) {
  if (!Array.isArray(blocks) || visited.has(blocks)) return 0;
  visited.add(blocks);
  let total = 0;
  for (const block of blocks) {
    total += 1;
    if (block?.type === 'toggle' && Array.isArray(block.blocks)) {
      total += countDocumentBlocks(block.blocks, visited);
    }
  }
  return total;
}

/** Compute maximal toggle nesting depth contained inside a block (0 for non-toggle, 1 for leaf toggle).
 * @param {any} block @param {Set<object>} [visited] @returns {number}
 */
export function maxToggleSubtreeDepth(block, visited = new Set()) {
  if (!block || typeof block !== 'object' || block.type !== 'toggle' || visited.has(block)) return 0;
  visited.add(block);
  let childMax = 0;
  if (Array.isArray(block.blocks)) {
    for (const child of block.blocks) {
      const d = maxToggleSubtreeDepth(child, visited);
      if (d > childMax) childMax = d;
    }
  }
  return 1 + childMax;
}

/** @param {unknown} value @param {Set<object>} [parents] */
function assertJsonValue(value, parents = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (typeof value !== 'object' || !value || parents.has(value)) throw new Error('文档只接受无循环的 JSON 数据。');
  const proto = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) throw new Error('文档只接受普通 JSON 对象。');
  parents.add(value);
  for (const item of Array.isArray(value) ? Array.from(value) : Object.values(value)) assertJsonValue(item, parents);
  parents.delete(value);
}

/** @param {Array<any>} blocks @param {{ ids: Set<string>, count: number }} ctx @param {number} depth */
function validateBlockList(blocks, ctx, depth) {
  if (!Array.isArray(blocks)) throw new Error('内容区块列表无效。');
  for (const block of blocks) {
    ctx.count += 1;
    if (ctx.count > MAX_DOCUMENT_BLOCKS) throw new Error('文档最多包含 500 个内容区块。');
    if (!block || typeof block !== 'object' || Array.isArray(block) || !validId(block.id) || typeof block.type !== 'string' || !block.type.trim() || ctx.ids.has(block.id)) {
      throw new Error('内容区块缺少身份或包含重复身份。');
    }
    ctx.ids.add(block.id);
    if (block.type === 'markdown' && typeof block.text !== 'string') throw new Error('Markdown 区块必须包含文本。');
    if (block.type === 'table') validateTable(block);
    if (block.type === 'media') validateMediaBlock(block);
    if (block.type === 'toggle') validateToggleBlockInternal(block, ctx, depth);
  }
}

/** @param {any} block @param {{ ids: Set<string>, count: number }} ctx @param {number} depth */
function validateToggleBlockInternal(block, ctx, depth) {
  if (depth >= MAX_TOGGLE_DEPTH) throw new Error(`折叠块最多支持嵌套 ${MAX_TOGGLE_DEPTH} 层。`);
  if (block.version !== TOGGLE_BLOCK_VERSION) throw new Error('折叠块版本无效。');
  if (typeof block.title !== 'string' || block.title.length > MAX_TOGGLE_TITLE_LENGTH || TOGGLE_CONTROL_CHAR_RE.test(block.title)) {
    throw new Error(`折叠块标题无效或超过 ${MAX_TOGGLE_TITLE_LENGTH} 字上限。`);
  }
  if (typeof block.collapsed !== 'boolean') throw new Error('折叠块展开状态无效。');
  if (!Array.isArray(block.blocks)) throw new Error('折叠块内容列表无效。');
  validateBlockList(block.blocks, ctx, depth + 1);
}

/** Strictly validate a standalone `type: 'toggle'` block (preserving unknown fields).
 * @param {unknown} input @param {number} [depth] @returns {ToggleBlock}
 */
export function validateToggleBlock(input, depth = 0) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('折叠块必须是一个对象。');
  assertJsonValue(input);
  const block = /** @type {any} */ (input);
  if (block.type !== 'toggle') throw new Error('折叠块类型无效。');
  if (!validId(block.id)) throw new Error('折叠块身份无效。');
  const ctx = { ids: new Set([block.id]), count: 1 };
  validateToggleBlockInternal(block, ctx, depth);
  return /** @type {ToggleBlock} */ (block);
}

/** Validate without silently normalizing or removing unknown fields/types.
 * @param {unknown} input @returns {RendererDocument}
 */
export function validateDocument(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('文档必须是一个对象。');
  assertJsonValue(input);
  const doc = /** @type {RendererDocument} */ (input);
  const formatAllowed = doc.format === DOCUMENT_FORMAT || LEGACY_DOCUMENT_FORMATS.includes(doc.format);
  if (!formatAllowed || doc.version !== DOCUMENT_VERSION) throw new Error('无法读取此文档版本，原文件不会被修改。');
  if (!validId(doc.id) || typeof doc.title !== 'string') throw new Error('文档身份或标题无效。');
  if (!Array.isArray(doc.blocks)) throw new Error('文档最多包含 500 个内容区块。');
  validateBlockList(doc.blocks, { ids: new Set(), count: 0 }, 0);
  let json;
  try { json = JSON.stringify(doc); } catch { throw new Error('文档必须能序列化为 JSON。'); }
  if (new TextEncoder().encode(json).length > MAX_DOCUMENT_BYTES) throw new Error('文档超过 8 MiB 上限。');
  return doc;
}

/** @param {RendererDocument} document */
export function serializeDocument(document) {
  return JSON.stringify(validateDocument(document));
}

/** @param {string} json @returns {RendererDocument} */
export function parseDocument(json) {
  if (typeof json !== 'string' || new TextEncoder().encode(json).length > MAX_DOCUMENT_BYTES) throw new Error('文档文件超过 8 MiB 上限。');
  let parsed;
  try { parsed = JSON.parse(json); } catch { throw new Error('文件不是有效的 JSON 文档。'); }
  return validateDocument(parsed);
}
