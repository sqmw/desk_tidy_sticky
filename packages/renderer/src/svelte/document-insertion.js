import { createBlockId } from '../document.js';
import { createTable } from '../table/index.js';
import { insertDocumentBlock, replaceDocumentBlock } from '../document-operations.js';

/** UI insertion policy composed from core commands. No DOM, storage, or timers.
 * @param {import('../document.js').RendererDocument} document
 * @param {'markdown' | 'table'} type
 * @param {number} index
 * @param {string | null} [reuseEmptyId]
 */
export function insertWritingBlock(document, type, index, reuseEmptyId = null) {
  const reusable = document.blocks.find(block => block.id === reuseEmptyId && block.type === 'markdown' && block.text === '');
  if (reusable && type === 'markdown') return { document, focusId: reusable.id };
  const block = type === 'table' ? createTable(3, 3) : { id: createBlockId(), type: 'markdown', text: '' };
  if (reusable) {
    // A typed slash is a transient command; conversion preserves extension metadata.
    const replacement = { ...reusable, ...block, id: reusable.id };
    return { document: replaceDocumentBlock(document, replacement), focusId: reusable.id };
  }
  return { document: insertDocumentBlock(document, block, index), focusId: block.id };
}
