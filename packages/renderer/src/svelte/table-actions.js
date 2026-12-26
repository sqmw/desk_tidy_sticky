import {
  getCellAt, setColumnWidth, setTableHeaders, insertRow, deleteRow, moveRow,
  insertColumn, deleteColumn, moveColumn, mergeCells, splitCell,
  clearCells, duplicateRow, duplicateColumn, TABLE_LIMITS,
} from '../table/index.js';

/** @typedef {import('../table/index.js').Table} Table */
/** @typedef {import('../table/index.js').Rect} Rect */

/** @param {Table} table @param {string} name @param {Rect} selection @param {number} viewportWidth */
export function tableAction(table, name, selection, viewportWidth) {
  const { row, column, cell } = getCellAt(table, selection.top, selection.left);
  switch (name) {
    case 'row-before': return insertRow(table, row);
    case 'row-after': return insertRow(table, row + cell.rowSpan);
    case 'row-delete': return deleteRow(table, row);
    case 'row-duplicate': return duplicateRow(table, row);
    case 'row-up': return moveRow(table, row, row - 1);
    case 'row-down': return moveRow(table, row, row + 1);
    case 'column-before': return insertColumn(table, column);
    case 'column-after': return insertColumn(table, column + cell.colSpan);
    case 'column-delete': return deleteColumn(table, column);
    case 'column-duplicate': return duplicateColumn(table, column);
    case 'column-left': return moveColumn(table, column, column - 1);
    case 'column-right': return moveColumn(table, column, column + 1);
    case 'merge': return mergeCells(table, selection);
    case 'split': return splitCell(table, row, column);
    case 'clear': return clearCells(table, selection);
    case 'header-row': return setTableHeaders(table, { headerRows: table.headerRows ? 0 : 1, headerColumns: table.headerColumns });
    case 'header-column': return setTableHeaders(table, { headerRows: table.headerRows, headerColumns: table.headerColumns ? 0 : 1 });
    case 'fit-width': {
      const target = Math.max(0, Math.floor(viewportWidth));
      const currentTotal = table.columns.reduce((sum, entry) => sum + entry.width, 0);
      const scale = currentTotal > 0 ? target / currentTotal : 1;
      const widths = table.columns.map(entry =>
        Math.max(TABLE_LIMITS.minColumnWidth, Math.min(TABLE_LIMITS.maxColumnWidth, Math.floor(entry.width * scale))),
      );
      let remainder = target - widths.reduce((sum, w) => sum + w, 0);
      if (remainder > 0) {
        for (let c = widths.length - 1; c >= 0 && remainder > 0; c--) {
          const room = TABLE_LIMITS.maxColumnWidth - widths[c];
          if (room <= 0) continue;
          const add = Math.min(room, remainder);
          widths[c] += add;
          remainder -= add;
        }
      }
      let next = table;
      for (let c = 0; c < widths.length; c++) next = setColumnWidth(next, c, widths[c]);
      return next;
    }
    case 'equal-width': {
      const total = table.columns.reduce((sum, entry) => sum + entry.width, 0);
      const width = Math.max(TABLE_LIMITS.minColumnWidth, Math.min(TABLE_LIMITS.maxColumnWidth, Math.floor(total / table.columns.length)));
      let next = table;
      for (let c = 0; c < table.columns.length; c++) next = setColumnWidth(next, c, width);
      return next;
    }
    default: throw new Error('未知的表格操作。');
  }
}

export const actionNotices = {
  'row-before': '已插入行。', 'row-after': '已插入行。', 'row-delete': '已删除行，可撤销。', 'row-duplicate': '已复制当前行。',
  'row-up': '已上移当前行。', 'row-down': '已下移当前行。',
  'column-before': '已插入列。', 'column-after': '已插入列。', 'column-delete': '已删除列，可撤销。', 'column-duplicate': '已复制当前列。',
  'column-left': '已左移当前列。', 'column-right': '已右移当前列。',
  merge: '已合并选区并保留全部内容，撤销可恢复原分布。', split: '已拆分单元格，内容保留在左上格。',
  clear: '已清空选区内容，合并结构和行列设置仍保留，可撤销。',
  'header-row': '已更新表头行。', 'header-column': '已更新表头列。',
  'fit-width': '已调整列宽以适应当前窗口。', 'equal-width': '已均分列宽。',
};
