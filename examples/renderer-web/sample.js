import { createDocument, createTable, setCellContent, setColumnWidth, setTableHeaders, createBlockId } from '../../packages/renderer/src/index.js';

export function createSample() {
  const doc = createDocument('## 留一点空间，给新的想法\n\n写下计划，也记录过程。文字、清单和表格，在同一份文档里。');
  doc.title = '这一周，慢慢完成';
  let table = createTable(5, 4);
  const values = [
    ['事项', '安排', '状态', '随手记'],
    ['阅读与整理', '周一 · 上午', '**进行中**', '把重点写成自己的话'],
    ['做一个小作品', '周三 · 下午', '准备开始', '先做出能用的一小步'],
    ['散步，换个视角', '每天 · 傍晚', '留给自己', '不用把每个格子填满'],
    ['', '', '', ''],
  ];
  for (let r = 0; r < values.length; r++) for (let c = 0; c < values[r].length; c++) table = setCellContent(table, r, c, values[r][c]);
  for (let c = 0; c < 4; c++) table = setColumnWidth(table, c, [185, 155, 135, 265][c]);
  table = setTableHeaders(table, { headerRows: 1, headerColumns: 0 });
  doc.blocks.push(table, { id: createBlockId(), type: 'markdown', text: '### 想法收集\n\n- [ ] 为最重要的一件事留出整段时间\n- [ ] 回看这一周的小进展\n\n> 把计划写下来，是为了更从容地行动。' });
  return doc;
}
