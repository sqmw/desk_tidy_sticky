import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const repo=fileURLToPath(new URL('../../', import.meta.url));
const main=repo;
const req=createRequire(path.join(main,'package.json'));
const browserRequire=process.env.BROWSER_TEST_NODE_MODULES ? createRequire(path.join(process.env.BROWSER_TEST_NODE_MODULES,'package.json')) : req;
const {chromium}=browserRequire('playwright');
const {createServer}=await import(pathToFileURL(req.resolve('vite')));
const {svelte}=await import(pathToFileURL(path.join(main,'node_modules/@sveltejs/vite-plugin-svelte/src/index.js')));
const temp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'desk-e003-inline-')));
fs.symlinkSync(path.join(main,'node_modules'),path.join(temp,'node_modules'));
fs.writeFileSync(path.join(temp,'index.html'),'<html><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>');
fs.writeFileSync(path.join(temp,'main.js'),`import {mount} from 'svelte'; import App from './App.svelte'; mount(App,{target:document.getElementById('app')});`);
fs.writeFileSync(path.join(temp,'App.svelte'),`<script>
 import RichTableCell from '${repo}/packages/renderer/src/svelte/RichTableCell.svelte';
 import {renderTableInline} from '${repo}/packages/renderer/src/table-inline.js';
 import * as helpers from '${repo}/packages/renderer/src/svelte/inline-dom.js';
 let source=$state('initial'); let readonly=$state(false); let cell; let changes=$state([]);
 $effect(()=>{window.test={set:(value)=>{source=value;},get:()=>source,changed:()=>changes,cell,render:renderTableInline,helpers,readonly:(value)=>{readonly=value;}};});
</script>
<div style="font:14px/1.5 sans-serif; width:560px">
<table style="border-collapse:collapse;table-layout:fixed;width:100%;"><tbody><tr><td style="padding:0;border:1px solid #ccc"><RichTableCell bind:this={cell} content={source} label="Cell" position="0:0" {readonly} onInput={(value)=>{source=value; changes=[...changes,value];}} /></td><td style="width:180px;padding:12px;border:1px solid #ccc">Other cell</td></tr><tr><td>Next row</td><td>Neighbor</td></tr></tbody></table>
<button onclick={()=>cell.format('bold')}>Bold</button><button onclick={()=>cell.format('italic')}>Italic</button><button onclick={()=>cell.format('underline')}>Underline</button><button onclick={()=>cell.format('strike')}>Strike</button><button onclick={()=>cell.format('link','')}>Unlink</button><button onclick={()=>cell.format('link','https://example.com/new')}>Link</button><button onclick={()=>cell.format('code')}>Code</button><button>Blur</button></div>`);
const server=await createServer({configFile:false,root:temp,cacheDir:path.join(temp,'cache'),plugins:[svelte({configFile:false})],server:{host:'127.0.0.1',port:0,fs:{allow:[temp,fs.realpathSync(repo),main]}}});
let browser;
try {
 await server.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})});
 const page=await browser.newPage({viewport:{width:900,height:700}}); const errors=[];
 page.on('pageerror',e=>errors.push(String(e))); page.on('console',m=>{if(m.type()==='error')console.log('PAGE',m.text());});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
 const cell=page.getByRole('textbox',{name:'Cell'});await cell.waitFor();
 const set=async source=>{await page.evaluate(source=>window.test.set(source),source);await page.waitForTimeout(20);};
 const all=async()=>cell.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);});
 const current=()=>page.evaluate(()=>window.test.get());
 const round=()=>page.evaluate(()=>{const d=document.createElement('div');d.innerHTML=window.test.render(window.test.get());return {text:d.textContent,html:d.innerHTML};});
 const select=async(start,end)=>cell.evaluate((el,{start,end})=>{const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;let offset=0;const r=document.createRange();let a=false;while(n=walker.nextNode()){if(!a&&start<=offset+n.length){r.setStart(n,start-offset);a=true;}if(end<=offset+n.length){r.setEnd(n,end-offset);break;}offset+=n.length;}const s=getSelection();s.removeAllRanges();s.addRange(r);},{start,end});
 for(const source of ['', '  spaced  ', '長'.repeat(110), '**bold** and *italic* [link](https://example.com)', '<span style="font-size: 24px; line-height: 1.7; color: #123456">bigger **text**</span>']) {
  await set(source);const before=await cell.boundingBox();const tableBefore=await page.locator('table').boundingBox(); const changes=await page.evaluate(()=>window.test.changed().length);
  await cell.click();await page.getByRole('button',{name:'Blur',exact:true}).click();const after=await cell.boundingBox();const tableAfter=await page.locator('table').boundingBox();
  assert.deepEqual(after,before);assert.deepEqual(tableAfter,tableBefore);assert.equal(await current(),source);assert.equal(await page.evaluate(()=>window.test.changed().length),changes);
 }
 console.log('PASS geometry, blank, long, formatted cells and focus no-op exact source');
 await set('alpha beta gamma');await cell.click();await select(6,10);await page.getByRole('button',{name:'Bold',exact:true}).click();assert.equal(await current(),'alpha **beta** gamma');assert.equal(await cell.locator('strong').innerText(),'beta');
 await page.getByRole('button',{name:'Italic',exact:true}).click();assert.match(await current(),/font-weight: bold; font-style: italic/);assert.equal((await round()).text,'alpha beta gamma');
 await page.getByRole('button',{name:'Bold',exact:true}).click();assert.equal(await current(),'alpha *beta* gamma');
 await page.getByRole('button',{name:'Link',exact:true}).click();assert.match(await current(),/\[\*beta\*\]\(https:\/\/example.com\/new\)/);
 await page.getByRole('button',{name:'Unlink',exact:true}).click();assert.equal(await current(),'alpha *beta* gamma');
 await page.getByRole('button',{name:'Underline',exact:true}).click();assert.match(await current(),/<u>.*beta.*<\/u>/);
 await page.getByRole('button',{name:'Strike',exact:true}).click();assert.match(await current(),/~~/);
 await page.getByRole('button',{name:'Strike',exact:true}).click();await page.getByRole('button',{name:'Underline',exact:true}).click();assert.equal(await current(),'alpha *beta* gamma');
 console.log('PASS Range partial selection, nested bold/italic/underline/strike toggle and link/unlink');
 await set('**alpha beta gamma**');await cell.click();await select(6,10);await page.getByRole('button',{name:'Bold',exact:true}).click();assert.equal((await round()).text,'alpha beta gamma');assert.equal(await current(),'**alpha **beta** gamma**');
 console.log('PASS removing format only inside a previously formatted range');
 await set('');await cell.click();await page.getByRole('button',{name:'Bold',exact:true}).click();await page.keyboard.type('new');assert.equal(await current(),'**new**');
 await page.getByRole('button',{name:'Bold',exact:true}).click();await page.keyboard.type(' plain');assert.equal((await round()).text,'new plain');assert.equal(await current(),'**new** plain');
 console.log('PASS collapsed format typing mode and turn-off');
 await set('x');await page.evaluate(()=>window.test.cell.focus('end'));await page.keyboard.press('Shift+Enter');await page.keyboard.type('y');await page.keyboard.press('Shift+Enter');assert.equal(await current(),'x\ny\n');assert.equal((await round()).text,'x\ny\n');
 console.log('PASS soft line break and terminal newline persistence');
 const rich='<span class="custom" style="color: #123456; background-color: #ffffff; font-weight: 600; font-style: italic; text-decoration: underline; font-size: 20px; line-height: 1.6">rich</span> ![alt](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7 "title"){w=20px,h=12px} [label](https://example.com/?a=1&b=2)';
 await set(rich);await page.evaluate(()=>window.test.cell.focus('end'));await page.keyboard.type('!');const richRound=await round();assert.match(richRound.html,/class="custom"/);assert.match(richRound.html,/line-height: 1.6/);assert.match(richRound.html,/width: 20px; height: 12px/);assert.match(richRound.html,/title="title"/);assert.match(richRound.html,/href="https:\/\/example.com\/\?a=1&amp;b=2"/);
 console.log('PASS allowed span attributes, image size/title/alt and link query remain after nearby edit');
 await set('');await cell.click();await cell.evaluate(el=>{const dt=new DataTransfer();dt.setData('text/plain','**literal** <x> `code`');el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));});assert.equal((await round()).text,'**literal** <x> `code`');assert.equal(await cell.locator('strong').count(),0);
 await all();await cell.evaluate(el=>{const dt=new DataTransfer();dt.setData('text/html','<b>bold <i>italic</i></b><span style="color:red;position:fixed" onclick="window.injected=1">red</span><script>window.injected=1</script><a href="javascript:alert(1)">bad</a>');dt.setData('text/plain','fallback');el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));});assert.equal((await round()).text,'bold italicredbad');assert.match((await round()).html,/font-style: italic/);assert.doesNotMatch((await round()).html,/position|onclick|javascript|script/);assert.equal(await page.evaluate(()=>window.injected),undefined);
 console.log('PASS literal plain paste, safe rich paste, nested style preservation and HTML sanitation');
 await set('原');await page.evaluate(()=>window.test.cell.focus('end'));const before=await page.evaluate(()=>window.test.changed().length);await cell.evaluate(el=>{window.imeNode=el.firstChild;el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));el.firstChild.textContent='原中文';const r=document.createRange();r.selectNodeContents(el);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'中文',isComposing:true}));});assert.equal(await page.evaluate(()=>window.test.changed().length),before);await page.evaluate(()=>window.test.set(window.test.get()));assert.equal(await cell.evaluate(el=>el.firstChild===window.imeNode),true);await cell.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'中文'})));assert.equal(await current(),'原中文');
 console.log('PASS composition event sequence does not redraw or emit partial composition');

 await set('**kept**');await page.evaluate(()=>window.test.cell.focus('end'));await cell.evaluate(el=>window.retained=el.querySelector('strong'));await page.keyboard.type('!');assert.equal(await cell.evaluate(el=>el.querySelector('strong')===window.retained),true);await set('external undo');assert.equal(await cell.innerText(),'external undo');
 console.log('PASS parent input echo preserves DOM and true external undo replaces it while focused');
 for(const source of ['\n\n', 'a\n\nb\n', '  a  ', '<span style="color: red">**a**</span>\n<span style="color: red">*b*</span>']) {
   await set(source);await page.evaluate(()=>window.test.cell.focus('end'));await page.keyboard.type('Z');assert.equal((await round()).text,await cell.textContent());
 }
 const complex=await page.evaluate(()=>{const d=document.createElement('div');d.innerHTML='<strong>粗体 <em>斜体 <code>a*[]`</code></em> 尾部</strong><p><br></p><p></p><p>末尾</p>';const source=window.test.helpers.readInlineDom(d);const target=document.createElement('div');target.innerHTML=window.test.render(source);return {source,html:target.innerHTML,text:target.textContent};});assert.match(complex.text,/粗体 斜体 a\*\[\]` 尾部\n\n\n末尾/);assert.doesNotMatch(complex.html,/&lt;span/);
 console.log('PASS blank/trailing lines, Unicode, safe span multiline and nested literal code round trips');
 await set('起');await page.evaluate(()=>window.test.cell.focus('end'));const cdp=await page.context().newCDPSession(page);const beforeNative=await page.evaluate(()=>window.test.changed().length);await cdp.send('Input.imeSetComposition',{text:'中',selectionStart:1,selectionEnd:1});assert.equal(await page.evaluate(()=>window.test.changed().length),beforeNative);await cdp.send('Input.imeSetComposition',{text:'中文',selectionStart:2,selectionEnd:2});assert.equal(await page.evaluate(()=>window.test.changed().length),beforeNative);await cdp.send('Input.insertText',{text:'中文'});assert.equal(await current(),'起中文');
 await set('');await cell.click();await page.getByRole('button',{name:'Bold',exact:true}).click();await cdp.send('Input.imeSetComposition',{text:'输入',selectionStart:2,selectionEnd:2});await cdp.send('Input.insertText',{text:'输入'});assert.equal((await round()).text,'输入');assert.match(await current(),/\*\*输入\*\*/);
 console.log('PASS native Chromium IME composition update/commit and pending bold with Chinese input');

 await set('');await cell.click();await page.getByRole('button',{name:'Code',exact:true}).click();await page.keyboard.type('hello');assert.equal(await cell.locator('code').count(),1);assert.equal(await current(),'`hello`');console.log('PASS pending inline code stays in one padded element during continued typing');

 await set('x\n');await page.evaluate(()=>window.test.cell.focus('end'));await page.keyboard.press('Backspace');assert.equal(await current(),'x');await page.keyboard.press('Backspace');assert.equal(await current(),'');
 console.log('PASS terminal caret placeholder does not trap backspace');
 assert.deepEqual(errors,[]);console.log('ARTIFACTS '+temp);
} finally {await browser?.close();await server.close();}
