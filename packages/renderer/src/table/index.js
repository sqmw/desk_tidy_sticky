/** @typedef {import('./model.js').Table} Table */
/** @typedef {import('./model.js').Cell} Cell */
/** @typedef {import('./model.js').Row} Row */
/** @typedef {import('./model.js').Column} Column */
/** @typedef {import('./model.js').Rect} Rect */
/** @typedef {import('./model.js').CellPosition} CellPosition */
/** @typedef {import('./history.js').TableHistory} TableHistory */
/** @typedef {import('./history.js').HistoryOptions} HistoryOptions */

export { TABLE_LIMITS, createTable, validateTable, getCellAt } from './model.js';
export { setCellContent, setColumnWidth, setTableHeaders, insertRow, deleteRow, moveRow, insertColumn, deleteColumn, moveColumn, mergeCells, splitCell, pasteCells } from './operations.js';
export { parseTsv, toTsv } from './clipboard.js';
export { createHistory, HISTORY_DEFAULT_MAX_BYTES } from './history.js';
export { clearCells, duplicateRow, duplicateColumn, copyTableSelection, pasteTableSelection } from './selection-operations.js';
