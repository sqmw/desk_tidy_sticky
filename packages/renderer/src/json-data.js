/** Copy plain JSON data, including reactive proxies, without dropping fields.
 * @template T @param {T} value @returns {T}
 */
export function cloneJsonData(value) {
  const parents = new Set();
  /** @param {any} input @param {number} depth @returns {any} */
  function copy(input, depth) {
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return input;
    if (typeof input === 'number' && Number.isFinite(input)) return input;
    if (depth > 100 || !input || typeof input !== 'object' || parents.has(input)) throw new Error('内容必须是深度不超过 100 层、无循环的 JSON 数据。');
    const proto = Object.getPrototypeOf(input);
    if (!Array.isArray(input) && proto !== Object.prototype && proto !== null) throw new Error('内容只接受普通 JSON 对象。');
    parents.add(input);
    const result = Array.isArray(input)
      ? Array.from(input, item => copy(item, depth + 1))
      : Object.fromEntries(Object.entries(input).map(([key, item]) => [key, copy(item, depth + 1)]));
    parents.delete(input);
    return result;
  }
  return copy(value, 0);
}
