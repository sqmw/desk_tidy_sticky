import { createBlockId, createToggleBlock } from '../document.js';
import { createTable } from '../table/index.js';
import { insertDocumentBlock, replaceDocumentBlock, insertBlockInList, replaceBlockInList } from '../document-operations.js';

/** Build a new block for UI insertion. @param {'markdown' | 'table' | 'toggle'} type */
function buildBlock(type) {
  if (type === 'table') return createTable(3, 3);
  if (type === 'toggle') return createToggleBlock();
  return { id: createBlockId(), type: 'markdown', text: '' };
}

/** UI insertion policy on a block list (root or nested toggle). No DOM, storage, or timers.
 * @param {Array<any>} blocks
 * @param {'markdown' | 'table' | 'toggle'} type
 * @param {number} index
 * @param {string | null} [reuseEmptyId]
 */
export function insertWritingBlockInList(blocks, type, index, reuseEmptyId = null) {
  const reusable = blocks.find(block => block.id === reuseEmptyId && block.type === 'markdown' && block.text === '');
  if (reusable && type === 'markdown') return { blocks, focusId: reusable.id };
  const block = buildBlock(type);
  if (reusable) {
    const { text: _dropText, ...rest } = reusable;
    const replacement = { ...rest, ...block, id: reusable.id };
    return { blocks: replaceBlockInList(blocks, replacement), focusId: reusable.id };
  }
  return { blocks: insertBlockInList(blocks, block, index), focusId: block.id };
}

/** UI insertion policy composed from core commands. No DOM, storage, or timers.
 * @param {import('../document.js').RendererDocument} document
 * @param {'markdown' | 'table' | 'toggle'} type
 * @param {number} index
 * @param {string | null} [reuseEmptyId]
 */
export function insertWritingBlock(document, type, index, reuseEmptyId = null) {
  const reusable = document.blocks.find(block => block.id === reuseEmptyId && block.type === 'markdown' && block.text === '');
  if (reusable && type === 'markdown') return { document, focusId: reusable.id };
  const block = buildBlock(type);
  if (reusable) {
    const { text: _dropText, ...rest } = /** @type {import('../document.js').MarkdownSection} */ (reusable);
    const replacement = { ...rest, ...block, id: reusable.id };
    return { document: replaceDocumentBlock(document, replacement), focusId: reusable.id };
  }
  return { document: insertDocumentBlock(document, block, index), focusId: block.id };
}
