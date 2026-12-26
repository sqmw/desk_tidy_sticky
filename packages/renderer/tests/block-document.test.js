import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBlocks, serializeBlocks, splitBlock, mergeBlockBackward, mergeMarkdownSectionsBackward,
  convertBlock, indentBlock, markdownShortcut, toggleTodoBlock,
  moveBlocks, shiftBlocks, convertBlocks, indentBlocks, setTodosChecked, findContiguousSameTypeRun,
} from '../src/block-document.js';

const SAMPLE = [
  '# 标题',
  '',
  '一段 **粗体** 文字',
  '第二行',
  '',
  '- 苹果',
  '- 香蕉',
  '  - 子项',
  '',
  '1. 第一步',
  '2. 第二步',
  '',
  '- [ ] 待办',
  '- [x] 已办',
  '',
  '> 引用一句',
  '',
  '```js',
  'const x = 1;',
  '```',
  '',
  '---',
  '',
  '结尾',
].join('\n');

test('markdown parses into one block per line-level unit', () => {
  const blocks = parseBlocks(SAMPLE);
  assert.deepEqual(blocks.map(b => b.type), [
    'heading', 'paragraph', 'bullet', 'bullet', 'bullet',
    'numbered', 'numbered', 'todo', 'todo', 'quote', 'code', 'divider', 'paragraph',
  ]);
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[1].text, '一段 **粗体** 文字\n第二行');
  assert.equal(blocks[4].indent, 1);
  assert.equal(blocks[8].checked, true);
  assert.equal(blocks[10].language, 'js');
});

test('blocks serialize back to equivalent markdown', () => {
  assert.equal(serializeBlocks(parseBlocks(SAMPLE)), SAMPLE);
  assert.equal(serializeBlocks(parseBlocks('')), '');
  assert.equal(parseBlocks('')[0].type, 'paragraph');
});

test('markdown tables and html survive as raw blocks, never dropped', () => {
  const md = '| a | b |\n| --- | --- |\n| 1 | 2 |\n\n<div>hi</div>';
  const blocks = parseBlocks(md);
  assert.deepEqual(blocks.map(b => b.type), ['raw', 'raw']);
  assert.equal(serializeBlocks(blocks), md);
});

test('enter splits: lists continue, headings fall back, empty item exits list', () => {
  const blocks = parseBlocks('# 标题\n\n- 苹果\n- ');
  const heading = splitBlock(blocks, blocks[0].id, '标', '题');
  assert.deepEqual(heading.blocks.map(b => [b.type, b.text]), [
    ['heading', '标'], ['paragraph', '题'], ['bullet', '苹果'], ['bullet', ''],
  ]);
  const item = splitBlock(blocks, blocks[1].id, '苹', '果');
  assert.deepEqual(item.blocks.slice(1).map(b => [b.type, b.text]), [
    ['bullet', '苹'], ['bullet', '果'], ['bullet', ''],
  ]);
  const exit = splitBlock(blocks, blocks[2].id, '', '');
  assert.equal(exit.blocks[2].type, 'paragraph');
  assert.equal(exit.focusId, blocks[2].id);
});

test('backspace demotes styled blocks first, then merges', () => {
  const blocks = parseBlocks('第一段\n\n## 小节\n\n第二段');
  const demoted = mergeBlockBackward(blocks, blocks[1].id);
  assert.equal(demoted.blocks[1].type, 'paragraph');
  assert.equal(demoted.blocks.length, 3);
  const merged = mergeBlockBackward(blocks, blocks[2].id);
  assert.equal(merged.blocks.length, 2);
  assert.equal(merged.blocks[1].text, '小节第二段');
  assert.equal(merged.caretText, '小节');
  assert.equal(mergeBlockBackward(blocks, blocks[0].id), null);
});

test('turn into, indent and todo toggle keep content and identity', () => {
  const blocks = parseBlocks('普通文字');
  const id = blocks[0].id;
  const heading = convertBlock(blocks, id, 'heading', { level: 2 });
  assert.deepEqual([heading[0].id, heading[0].type, heading[0].level, heading[0].text], [id, 'heading', 2, '普通文字']);
  const todo = convertBlock(heading, id, 'todo');
  assert.equal(toggleTodoBlock(todo, id)[0].checked, true);
  assert.equal(indentBlock(todo, id, 1)[0].indent, 1);
  assert.equal(indentBlock(todo, id, -1)[0].indent, 0);
  assert.throws(() => convertBlock(blocks, id, 'nope'), /不支持/);
});

test('markdown shortcuts match notion triggers', () => {
  assert.deepEqual(markdownShortcut('# '), { type: 'heading', props: { level: 1 }, rest: '' });
  assert.equal(markdownShortcut('### ').props.level, 3);
  assert.equal(markdownShortcut('- ').type, 'bullet');
  assert.equal(markdownShortcut('1. ').type, 'numbered');
  assert.deepEqual(markdownShortcut('- [x] '), { type: 'todo', props: { checked: true }, rest: '' });
  assert.equal(markdownShortcut('> ').type, 'quote');
  assert.equal(markdownShortcut('---').type, 'divider');
  assert.deepEqual(markdownShortcut('```ts'), { type: 'code', props: { language: 'ts' }, rest: '' });
  assert.equal(markdownShortcut('普通文字 '), null);
  assert.equal(markdownShortcut('# 标题'), null);
});

test('numbered lists renumber per indent run', () => {
  const blocks = parseBlocks('1. a\n1. b\n  1. b1\n  1. b2\n1. c');
  assert.equal(serializeBlocks(blocks), '1. a\n2. b\n  1. b1\n  2. b2\n3. c');
});

test('inline HTML formatted paragraphs stay paragraphs rather than raw blocks', () => {
  const md = [
    '<u>整行下划线</u>',
    '',
    '<span class="rt-c-red">红色开头</span>普通后缀',
    '',
    '<span class="rt-bg-yellow">高亮开头</span>',
    '',
    '<del>删除线</del>',
    '',
    '<div>真正的块级 HTML</div>',
  ].join('\n');
  const blocks = parseBlocks(md);
  assert.deepEqual(blocks.map(b => b.type), ['paragraph', 'paragraph', 'paragraph', 'paragraph', 'raw']);
  assert.equal(serializeBlocks(blocks), md);
});

test('multi-block moveBlocks, self-drop no-op, shiftBlocks, convertBlocks, indentBlocks, setTodosChecked, and same-type run', () => {
  const blocks = parseBlocks('# 标题\n\n- [ ] 任务一\n- [ ] 任务二\n- [ ] 任务三\n\n> 引用\n\n<div>raw</div>');
  const [h, t1, t2, t3, q, raw] = blocks;

  // Same-type run detection
  assert.deepEqual(findContiguousSameTypeRun(blocks, t2.id), [t1.id, t2.id, t3.id]);
  assert.deepEqual(findContiguousSameTypeRun(blocks, t1.id), [t1.id, t2.id, t3.id]);
  assert.deepEqual(findContiguousSameTypeRun(blocks, q.id), [q.id]);
  assert.deepEqual(findContiguousSameTypeRun(blocks, 'missing'), []);

  // Self-drop onto any selected block is an exact no-op
  assert.equal(moveBlocks(blocks, [t1.id, t2.id, t3.id], t2.id, true), blocks);
  assert.equal(moveBlocks(blocks, [t1.id, t2.id, t3.id], t1.id, false), blocks);

  // Move non-adjacent or contiguous multi-selection preserving document order
  const movedBeforeHeading = moveBlocks(blocks, [t3.id, t1.id], h.id, false);
  assert.deepEqual(movedBeforeHeading.map(b => b.id), [t1.id, t3.id, h.id, t2.id, q.id, raw.id]);

  // Shift up / down and clamp at edges
  const shiftedUp = shiftBlocks(blocks, [t1.id, t2.id, t3.id], -1);
  assert.deepEqual(shiftedUp.map(b => b.id), [t1.id, t2.id, t3.id, h.id, q.id, raw.id]);
  assert.equal(shiftBlocks(shiftedUp, [t1.id, t2.id, t3.id], -1), shiftedUp);
  const shiftedDown = shiftBlocks(blocks, [t1.id, t2.id, t3.id], 1);
  assert.deepEqual(shiftedDown.map(b => b.id), [h.id, q.id, t1.id, t2.id, t3.id, raw.id]);

  // Batch convert skips raw blocks safely and preserves ids + text
  const converted = convertBlocks(blocks, [t1.id, t2.id, raw.id], 'bullet');
  assert.deepEqual(converted.map(b => b.type), ['heading', 'bullet', 'bullet', 'todo', 'quote', 'raw']);
  assert.equal(converted[1].id, t1.id);
  assert.equal(converted[1].text, '任务一');
  assert.equal(converted[5].text, '<div>raw</div>');

  // Batch indent clamps to [0..5] and only affects list types
  const indented = indentBlocks(blocks, [h.id, t1.id, t2.id], 1);
  assert.equal(indented[0].indent || 0, 0);
  assert.equal(indented[1].indent, 1);
  assert.equal(indented[2].indent, 1);
  assert.equal(indentBlocks(indented, [t1.id, t2.id], -3)[1].indent, 0);

  // Batch todo check/uncheck
  const allDone = setTodosChecked(blocks, [t1.id, t2.id, t3.id], true);
  assert.deepEqual(allDone.slice(1, 4).map(b => b.checked), [true, true, true]);
  const allOpen = setTodosChecked(allDone, [t1.id, t2.id, t3.id], false);
  assert.deepEqual(allOpen.slice(1, 4).map(b => b.checked), [false, false, false]);
});

test('parseBlocks and serializeBlocks round-trip explicit empty paragraphs without breaking POSIX newlines', () => {
  assert.equal(parseBlocks('1111\n').length, 1);
  assert.deepEqual(parseBlocks('1111\n\n').map(b => [b.type, b.text]), [['paragraph', '1111'], ['paragraph', '']]);
  assert.equal(serializeBlocks(parseBlocks('1111\n\n')), '1111\n\n');
  assert.deepEqual(parseBlocks('1111\n\n\n\n2222').map(b => [b.type, b.text]), [
    ['paragraph', '1111'], ['paragraph', ''], ['paragraph', '2222'],
  ]);
  assert.equal(serializeBlocks(parseBlocks('1111\n\n\n\n2222')), '1111\n\n\n\n2222');
  assert.deepEqual(parseBlocks('\n\n2222').map(b => [b.type, b.text]), [['paragraph', ''], ['paragraph', '2222']]);
  assert.equal(serializeBlocks(parseBlocks('\n\n2222')), '\n\n2222');
  assert.deepEqual(parseBlocks('\n\n').map(b => [b.type, b.text]), [['paragraph', ''], ['paragraph', '']]);
  assert.equal(serializeBlocks(parseBlocks('\n\n')), '\n\n');
});

test('mergeBlockBackward protects code and raw blocks while removing empty lines below them', () => {
  const codeAndEmpty = parseBlocks('```js\nconst keep = 1;\n```\n\n');
  assert.equal(codeAndEmpty.length, 2);
  const resCodeEmpty = mergeBlockBackward(codeAndEmpty, codeAndEmpty[1].id);
  assert.equal(resCodeEmpty.blocks.length, 1);
  assert.equal(resCodeEmpty.blocks[0].type, 'code');
  assert.equal(resCodeEmpty.blocks[0].text, 'const keep = 1;');
  assert.equal(resCodeEmpty.focusId, codeAndEmpty[0].id);

  const codeAndText = parseBlocks('```js\nconst keep = 1;\n```\n\nprose');
  assert.equal(mergeBlockBackward(codeAndText, codeAndText[1].id), null);

  const rawAndEmpty = parseBlocks('<div>keep</div>\n\n');
  const resRawEmpty = mergeBlockBackward(rawAndEmpty, rawAndEmpty[1].id);
  assert.equal(resRawEmpty.blocks.length, 1);
  assert.equal(resRawEmpty.blocks[0].type, 'raw');
  assert.equal(resRawEmpty.focusId, rawAndEmpty[0].id);

  const rawAndText = parseBlocks('<div>keep</div>\n\nprose');
  assert.equal(mergeBlockBackward(rawAndText, rawAndText[1].id), null);

  const divAndEmpty = parseBlocks('---\n\n');
  const resDivEmpty = mergeBlockBackward(divAndEmpty, divAndEmpty[1].id);
  assert.equal(resDivEmpty.blocks.length, 1);
  assert.equal(resDivEmpty.blocks[0].type, 'divider');

  const divAndText = parseBlocks('---\n\nprose');
  const resDivText = mergeBlockBackward(divAndText, divAndText[1].id);
  assert.equal(resDivText.blocks.length, 1);
  assert.equal(resDivText.blocks[0].text, 'prose');
});

test('mergeMarkdownSectionsBackward merges adjacent markdown sections across all boundary shapes', () => {
  // Empty second section below 1111
  const emptyBelow = mergeMarkdownSectionsBackward(parseBlocks('1111'), parseBlocks(''));
  assert.equal(emptyBelow.markdown, '1111');
  assert.equal(emptyBelow.focusIndex, 0);
  assert.equal(emptyBelow.toEnd, true);

  // Non-empty join with formatted previous line
  const joined = mergeMarkdownSectionsBackward(parseBlocks('**bold**'), parseBlocks('world'));
  assert.equal(joined.markdown, '**bold**world');
  assert.equal(joined.focusIndex, 0);
  assert.equal(joined.caretText, '**bold**');
  assert.equal(joined.toEnd, false);

  // Multi-block second section preserves trailing lines
  const multi = mergeMarkdownSectionsBackward(parseBlocks('1111'), parseBlocks('\n\n3333'));
  assert.equal(multi.markdown, '1111\n\n3333');
  assert.equal(multi.focusIndex, 0);
  assert.equal(multi.toEnd, true);

  // Colliding IDs between sections are safely deduplicated
  const a = parseBlocks('first');
  const b = [{ ...a[0], text: 'second' }];
  const deduped = mergeMarkdownSectionsBackward(a, b);
  assert.equal(deduped.markdown, 'firstsecond');

  // Code block at end of previous section is never destroyed
  const codePrevEmpty = mergeMarkdownSectionsBackward(parseBlocks('```ts\nlet a = 1;\n```'), parseBlocks(''));
  assert.equal(codePrevEmpty.markdown, '```ts\nlet a = 1;\n```');
  assert.equal(codePrevEmpty.toEnd, true);
  assert.equal(mergeMarkdownSectionsBackward(parseBlocks('```ts\nlet a = 1;\n```'), parseBlocks('after')), null);
});
