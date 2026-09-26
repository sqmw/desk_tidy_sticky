import { parseDocument, serializeDocument } from './document.js';

/** @param {import('./document.js').RendererDocument} document */
const copy = document => parseDocument(serializeDocument(document));
/** @param {import('./document.js').RendererDocument} document @param {string} id */
function position(document, id) {
  const index = document.blocks.findIndex(block => block.id === id);
  if (index < 0) throw new Error('区块不存在，操作未应用。');
  return index;
}
/** Pure document structure commands; no focus, UI, storage or browser dependency.
 * @param {import('./document.js').RendererDocument} document @param {any} block @param {number} [index]
 */
export function insertDocumentBlock(document, block, index = document.blocks.length) {
  if (!Number.isInteger(index) || index < 0 || index > document.blocks.length) throw new Error('区块插入位置无效。');
  const next = copy(document); next.blocks.splice(index, 0, block); return copy(next);
}
/** @param {import('./document.js').RendererDocument} document @param {any} block */
export function replaceDocumentBlock(document, block) {
  const next = copy(document); next.blocks[position(next, block.id)] = block; return copy(next);
}
/** @param {import('./document.js').RendererDocument} document @param {string} id @param {number} offset */
export function moveDocumentBlock(document, id, offset) {
  const next = copy(document), from = position(next, id), to = from + offset;
  if (!Number.isInteger(offset) || to < 0 || to >= next.blocks.length) throw new Error('区块移动位置无效。');
  const [block] = next.blocks.splice(from, 1); next.blocks.splice(to, 0, block); return next;
}
/** @param {import('./document.js').RendererDocument} document @param {string} id */
export function removeDocumentBlock(document, id) {
  const next = copy(document); next.blocks.splice(position(next, id), 1); return next;
}
