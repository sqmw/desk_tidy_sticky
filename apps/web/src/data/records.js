import { createBlockId, parseDocument, serializeDocument } from '../../../../packages/renderer/src/index.js';

export class RevisionConflict extends Error {
  constructor() { super('这份文档已在其他页面更新。当前草稿仍保留，请另存副本后重新打开。'); this.name = 'RevisionConflict'; }
}
export const copyDocument = document => parseDocument(serializeDocument(document));
export function validateRecord(record) {
  if (!record || record.id !== record.document?.id || !Number.isSafeInteger(record.revision) || record.revision < 1 ||
      !Number.isFinite(record.updatedAt) || !Number.isFinite(record.createdAt) || !Number.isFinite(new Date(record.updatedAt).getTime()) || !Number.isFinite(new Date(record.createdAt).getTime()) || typeof record.trashed !== 'boolean' || typeof record.starred !== 'boolean') {
    throw new Error('保存记录无效，原始数据未被覆盖。');
  }
  copyDocument(record.document);
  return record;
}
export function createRecord(document, now = Date.now()) {
  const copy = copyDocument(document);
  return { id: copy.id, document: copy, revision: 1, createdAt: now, updatedAt: now, starred: false, trashed: false };
}
export function updateRecord(current, document, expectedRevision, metadata = {}, now = Date.now()) {
  validateRecord(current);
  if (current.revision !== expectedRevision || current.id !== document.id) throw new RevisionConflict();
  if (current.revision === Number.MAX_SAFE_INTEGER) throw new Error('文档版本达到上限，请另存副本。');
  const next = { ...current, document: copyDocument(document), revision: current.revision + 1, updatedAt: now };
  for (const key of ['starred', 'trashed']) if (key in metadata) {
    if (typeof metadata[key] !== 'boolean') throw new Error('文档状态无效。');
    next[key] = metadata[key];
  }
  return next;
}
export function duplicateDocument(document, suffix = ' · 副本') {
  const copy = copyDocument(document);
  copy.id = createBlockId(); copy.title = (copy.title || '未命名文档') + suffix;
  return copy;
}
function extractBlockTexts(blocks, visited = new Set()) {
  if (!Array.isArray(blocks) || visited.has(blocks)) return [];
  visited.add(blocks);
  return blocks.flatMap(block => {
    if (!block || typeof block !== 'object') return [];
    if (block.type === 'markdown') return [block.text];
    if (block.type === 'table') return block.rows.flatMap(row => row.cells.filter(Boolean).map(cell => cell.content));
    if (block.type === 'media') return [block.name, block.caption || '', block.alt || ''];
    if (block.type === 'toggle') return [block.title || '', ...extractBlockTexts(block.blocks, visited)];
    return [];
  });
}
export function documentText(document) {
  return [document.title, ...extractBlockTexts(document.blocks)].join('\n');
}
export function selectRecords(records, { query = '', view = 'all' } = {}) {
  const needle = query.trim().toLocaleLowerCase();
  return records.filter(record => (view === 'trash' ? record.trashed : !record.trashed) && (view !== 'starred' || record.starred) && (!needle || documentText(record.document).toLocaleLowerCase().includes(needle)))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}
