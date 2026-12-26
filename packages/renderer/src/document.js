import { validateTable } from './table/index.js';
import { validateMediaBlock } from './media/model.js';

export const DOCUMENT_FORMAT = 'desk-tidy-renderer';
export const DOCUMENT_VERSION = 1;
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;

/** @param {unknown} value */
const validId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);

/** @typedef {{ id: string, type: 'markdown', text: string }} MarkdownSection */
/** @typedef {{ format: string, version: number, id: string, title: string, blocks: Array<any>, [key: string]: any }} RendererDocument */

let sequence = 0;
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

/** Validate without silently normalizing or removing unknown fields/types.
 * @param {unknown} input @returns {RendererDocument}
 */
export function validateDocument(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('文档必须是一个对象。');
  assertJsonValue(input);
  const doc = /** @type {RendererDocument} */ (input);
  if (doc.format !== DOCUMENT_FORMAT || doc.version !== DOCUMENT_VERSION) throw new Error('无法读取此文档版本，原文件不会被修改。');
  if (!validId(doc.id) || typeof doc.title !== 'string') throw new Error('文档身份或标题无效。');
  if (!Array.isArray(doc.blocks) || doc.blocks.length > 500) throw new Error('文档最多包含 500 个内容区块。');
  const ids = new Set();
  for (const block of doc.blocks) {
    if (!block || typeof block !== 'object' || !validId(block.id) || typeof block.type !== 'string' || !block.type.trim() || ids.has(block.id)) {
      throw new Error('内容区块缺少身份或包含重复身份。');
    }
    ids.add(block.id);
    if (block.type === 'markdown' && typeof block.text !== 'string') throw new Error('Markdown 区块必须包含文本。');
    if (block.type === 'table') validateTable(block);
    if (block.type === 'media') validateMediaBlock(block);
  }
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
