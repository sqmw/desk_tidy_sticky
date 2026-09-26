import { MAX_DOCUMENT_BYTES, createDocument, parseDocument, serializeDocument } from '../../../packages/renderer/src/index.js';
import { duplicateDocument } from './data/records.js';
export async function importFile(file) {
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error('文件超过 8 MiB 上限。');
  const text = await file.text();
  if (/\.json$/i.test(file.name)) return duplicateDocument(parseDocument(text), ' · 导入');
  if (!/\.(md|markdown|txt)$/i.test(file.name)) throw new Error('请选择文档 JSON、Markdown 或纯文本文件。');
  const document = createDocument(text); document.title = file.name.replace(/\.[^.]+$/, '') || '导入文档'; return document;
}
export function exportFile(document) {
  const url = URL.createObjectURL(new Blob([serializeDocument(document)], { type: 'application/json' }));
  const link = globalThis.document.createElement('a'); link.href = url;
  link.download = `${(document.title || '未命名文档').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100)}.json`;
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
