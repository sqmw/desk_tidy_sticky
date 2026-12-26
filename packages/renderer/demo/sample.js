import {
  createDocument,
  createTable,
  createToggleBlock,
  setCellContent,
  setColumnWidth,
  setTableHeaders,
  createBlockId,
} from '@sqmw/folio';

export function createSample() {
  const doc = createDocument('## 留一点空间，给新的想法\n\n写下计划，也记录过程。文字、清单、表格、多媒体与折叠块，在同一份文档里。');
  doc.title = 'Folio 示例文档';

  let table = createTable(5, 4);
  const values = [
    ['事项', '安排', '状态', '随手记'],
    ['阅读与整理', '周一 · 上午', '**进行中**', '把重点写成自己的话'],
    ['做一个小作品', '周三 · 下午', '准备开始', '先做出能用的一小步'],
    ['散步，换个视角', '每天 · 傍晚', '留给自己', '不用把每个格子填满'],
    ['', '', '', ''],
  ];
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      table = setCellContent(table, r, c, values[r][c]);
    }
  }
  for (let c = 0; c < 4; c++) table = setColumnWidth(table, c, [185, 155, 135, 265][c]);
  table = setTableHeaders(table, { headerRows: 1, headerColumns: 0 });

  const toggle = createToggleBlock({
    title: '展开查看：Folio 递归折叠块示例',
    collapsed: false,
    blocks: [
      {
        id: createBlockId(),
        type: 'markdown',
        text: '折叠块内部可以继续嵌套文字、清单、表格、媒体，乃至更深层的折叠块（最多 6 层）。',
      },
      createToggleBlock({
        title: '二级嵌套折叠块',
        collapsed: true,
        blocks: [
          { id: createBlockId(), type: 'markdown', text: '- [ ] 试试点击左侧箭头原地展开或收起' },
        ],
      }),
    ],
  });

  doc.blocks.push(
    table,
    toggle,
    {
      id: createBlockId(),
      type: 'markdown',
      text: '### 想法收集\n\n- [ ] 为最重要的一件事留出整段时间\n- [ ] 回看这一周的小进展\n\n> 把计划写下来，是为了更从容地行动。',
    },
  );
  return doc;
}
