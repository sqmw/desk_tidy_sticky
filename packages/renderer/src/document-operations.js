import { createBlockId, parseDocument, serializeDocument } from './document.js';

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

/** @param {import('./document.js').RendererDocument} document @param {string[]} ids */
function selectedPositions(document, ids) {
  if (!Array.isArray(ids) || !ids.length) throw new Error('没有选中区块，操作未应用。');
  if (new Set(ids).size !== ids.length) throw new Error('选中区块包含重复身份，操作未应用。');
  return ids.map(id => position(document, id)).sort((a, b) => a - b);
}

/**
 * Inclusive block range between two anchors, in document order. This is the
 * selection semantics behind shift-click; the view only supplies anchors.
 * @param {import('./document.js').RendererDocument} document
 * @param {string} anchorId @param {string} focusId @returns {string[]}
 */
export function blockSelectionRange(document, anchorId, focusId) {
  const from = position(document, anchorId), to = position(document, focusId);
  const [start, end] = from <= to ? [from, to] : [to, from];
  return document.blocks.slice(start, end + 1).map(block => block.id);
}

/**
 * Move the selected blocks (relative order preserved) so they land at
 * `targetIndex` in the document *without* the moved blocks. One call is one
 * undo transaction, however many blocks move.
 * @param {import('./document.js').RendererDocument} document
 * @param {string[]} ids @param {number} targetIndex
 */
export function moveDocumentBlocks(document, ids, targetIndex) {
  const positions = selectedPositions(document, ids);
  const remaining = document.blocks.length - positions.length;
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > remaining) {
    throw new Error('区块移动位置无效。');
  }
  const next = copy(document);
  const moving = positions.map(index => next.blocks[index]);
  for (const index of [...positions].reverse()) next.blocks.splice(index, 1);
  next.blocks.splice(targetIndex, 0, ...moving);
  return copy(next);
}

/**
 * Remove every selected block as one transaction.
 * @param {import('./document.js').RendererDocument} document @param {string[]} ids
 */
export function removeDocumentBlocks(document, ids) {
  const positions = selectedPositions(document, ids);
  const next = copy(document);
  for (const index of [...positions].reverse()) next.blocks.splice(index, 1);
  return next;
}

/**
 * Duplicate the selected blocks directly after the last selected one. Copies
 * get fresh block identities; table copies also get fresh row/column/cell
 * identities so two tables never share cell identity.
 * @param {import('./document.js').RendererDocument} document @param {string[]} ids
 * @param {() => string} [createId]
 */
export function duplicateDocumentBlocks(document, ids, createId = createBlockId) {
  const positions = selectedPositions(document, ids);
  const next = copy(document);
  const copies = positions.map(index => {
    const block = JSON.parse(JSON.stringify(next.blocks[index]));
    block.id = createId();
    if (block.type === 'table') {
      for (const column of block.columns) column.id = createId();
      for (const row of block.rows) {
        row.id = createId();
        for (const cell of row.cells) if (cell) cell.id = createId();
      }
    }
    return block;
  });
  next.blocks.splice(positions[positions.length - 1] + 1, 0, ...copies);
  return copy(next);
}
