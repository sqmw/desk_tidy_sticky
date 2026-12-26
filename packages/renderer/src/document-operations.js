import { createBlockId, parseDocument, serializeDocument } from './document.js';

/** @param {import('./document.js').RendererDocument} document */
const copy = document => parseDocument(serializeDocument(document));
/** @param {Array<any>} blocks @param {string} id */
function positionInList(blocks, id) {
  const index = blocks.findIndex(block => block.id === id);
  if (index < 0) throw new Error('区块不存在，操作未应用。');
  return index;
}

/** Recursively clone a block with fresh block/table identities while sharing immutable media assetIds.
 * @param {any} source @param {() => string} [createId]
 */
export function cloneBlockWithFreshIds(source, createId = createBlockId) {
  const block = JSON.parse(JSON.stringify(source));
  /** @param {any} node */
  function remap(node) {
    node.id = createId();
    if (node.type === 'table') {
      for (const column of node.columns) column.id = createId();
      for (const row of node.rows) {
        row.id = createId();
        for (const cell of row.cells) if (cell) cell.id = createId();
      }
    } else if (node.type === 'toggle' && Array.isArray(node.blocks)) {
      for (const child of node.blocks) remap(child);
    }
  }
  remap(block);
  return block;
}

/** Pure block-list operations shared by root Document APIs and nested DocumentBlockList. */
/** @param {Array<any>} blocks @param {any} block @param {number} [index] */
export function insertBlockInList(blocks, block, index = blocks.length) {
  if (!Number.isInteger(index) || index < 0 || index > blocks.length) throw new Error('区块插入位置无效。');
  const next = [...blocks];
  next.splice(index, 0, block);
  return next;
}
/** @param {Array<any>} blocks @param {any} block */
export function replaceBlockInList(blocks, block) {
  const next = [...blocks];
  next[positionInList(next, block.id)] = block;
  return next;
}
/** @param {Array<any>} blocks @param {string} id @param {number} offset */
export function moveBlockInList(blocks, id, offset) {
  const next = [...blocks], from = positionInList(next, id), to = from + offset;
  if (!Number.isInteger(offset) || to < 0 || to >= next.length) throw new Error('区块移动位置无效。');
  const [block] = next.splice(from, 1);
  next.splice(to, 0, block);
  return next;
}
/** @param {Array<any>} blocks @param {string} id */
export function removeBlockInList(blocks, id) {
  const next = [...blocks];
  next.splice(positionInList(next, id), 1);
  return next;
}
/** @param {Array<any>} blocks @param {string[]} ids */
function selectedPositionsInList(blocks, ids) {
  if (!Array.isArray(ids) || !ids.length) throw new Error('没有选中区块，操作未应用。');
  if (new Set(ids).size !== ids.length) throw new Error('选中区块包含重复身份，操作未应用。');
  return ids.map(id => positionInList(blocks, id)).sort((a, b) => a - b);
}
/** @param {Array<any>} blocks @param {string} anchorId @param {string} focusId @returns {string[]} */
export function blockRangeInList(blocks, anchorId, focusId) {
  const from = positionInList(blocks, anchorId), to = positionInList(blocks, focusId);
  const [start, end] = from <= to ? [from, to] : [to, from];
  return blocks.slice(start, end + 1).map(block => block.id);
}
/** @param {Array<any>} blocks @param {string[]} ids @param {number} targetIndex */
export function moveBlocksInList(blocks, ids, targetIndex) {
  const positions = selectedPositionsInList(blocks, ids);
  const remaining = blocks.length - positions.length;
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > remaining) {
    throw new Error('区块移动位置无效。');
  }
  const next = [...blocks];
  const moving = positions.map(index => next[index]);
  for (const index of [...positions].reverse()) next.splice(index, 1);
  next.splice(targetIndex, 0, ...moving);
  return next;
}
/** @param {Array<any>} blocks @param {string[]} ids */
export function removeBlocksInList(blocks, ids) {
  const positions = selectedPositionsInList(blocks, ids);
  const next = [...blocks];
  for (const index of [...positions].reverse()) next.splice(index, 1);
  return next;
}
/** @param {Array<any>} blocks @param {string[]} ids @param {() => string} [createId] */
export function duplicateBlocksInList(blocks, ids, createId = createBlockId) {
  const positions = selectedPositionsInList(blocks, ids);
  const next = [...blocks];
  const copies = positions.map(index => cloneBlockWithFreshIds(next[index], createId));
  next.splice(positions[positions.length - 1] + 1, 0, ...copies);
  return next;
}

/** Pure document structure commands; no focus, UI, storage or browser dependency.
 * @param {import('./document.js').RendererDocument} document @param {any} block @param {number} [index]
 */
export function insertDocumentBlock(document, block, index = document.blocks.length) {
  const next = copy(document); next.blocks = insertBlockInList(next.blocks, block, index); return copy(next);
}
/** @param {import('./document.js').RendererDocument} document @param {any} block */
export function replaceDocumentBlock(document, block) {
  const next = copy(document); next.blocks = replaceBlockInList(next.blocks, block); return copy(next);
}
/** @param {import('./document.js').RendererDocument} document @param {string} id @param {number} offset */
export function moveDocumentBlock(document, id, offset) {
  const next = copy(document); next.blocks = moveBlockInList(next.blocks, id, offset); return next;
}
/** @param {import('./document.js').RendererDocument} document @param {string} id */
export function removeDocumentBlock(document, id) {
  const next = copy(document); next.blocks = removeBlockInList(next.blocks, id); return next;
}

/**
 * Inclusive block range between two anchors, in document order. This is the
 * selection semantics behind shift-click; the view only supplies anchors.
 * @param {import('./document.js').RendererDocument} document
 * @param {string} anchorId @param {string} focusId @returns {string[]}
 */
export function blockSelectionRange(document, anchorId, focusId) {
  return blockRangeInList(document.blocks, anchorId, focusId);
}

/**
 * Move the selected blocks (relative order preserved) so they land at
 * `targetIndex` in the document *without* the moved blocks. One call is one
 * undo transaction, however many blocks move.
 * @param {import('./document.js').RendererDocument} document
 * @param {string[]} ids @param {number} targetIndex
 */
export function moveDocumentBlocks(document, ids, targetIndex) {
  const next = copy(document); next.blocks = moveBlocksInList(next.blocks, ids, targetIndex); return copy(next);
}

/**
 * Remove every selected block as one transaction.
 * @param {import('./document.js').RendererDocument} document @param {string[]} ids
 */
export function removeDocumentBlocks(document, ids) {
  const next = copy(document); next.blocks = removeBlocksInList(next.blocks, ids); return next;
}

/**
 * Duplicate the selected blocks directly after the last selected one. Copies
 * get fresh block identities; nested toggles and tables also get fresh
 * row/column/cell identities so no two tables share cell identity.
 * @param {import('./document.js').RendererDocument} document @param {string[]} ids
 * @param {() => string} [createId]
 */
export function duplicateDocumentBlocks(document, ids, createId = createBlockId) {
  const next = copy(document); next.blocks = duplicateBlocksInList(next.blocks, ids, createId); return copy(next);
}
