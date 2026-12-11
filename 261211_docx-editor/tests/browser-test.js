
import {schema,parseContent,serializeContent,formatting,stateFor,mountEditor} from '../editor.js';
import {makeParts,parseDoc,readPackage,overwriteAssessment,exportPackage} from '../docx.js';
import {createCommands} from '../commands.js';
import {TextSelection} from 'prosemirror-state';
import {markdownFragment,markdownInput,sanitizeHTML,looksLikeMarkdown} from '../markdown.js';
import {BlockSelection,selectBlock,selectedBlocks,moveBlocks,duplicateBlocks,deleteBlocks,toggleSection,toggleTask,collapsedAt,topBlocks} from '../blocks.js';
import {writeFile,chooseDestination} from '../files.js';
const out=document.querySelector('output');
function check(condition,message){if(!condition)throw Error(message);out.textContent+=message+'\n'}
try{
 const template=document.createElement('template');
 template.innerHTML='<p>Plain <strong>bold</strong> <em>italic</em> <u>underline</u> <s>strike</s></p><h1>Heading</h1><h2>Section</h2><ul><li><p>One</p></li><li><p>Two</p></li></ul><ol><li><p>Numbered</p></li></ol><blockquote><p>Quote</p></blockquote><table><tbody><tr><th><p>Header</p></th><th><p>Header 2</p></th></tr><tr><td><p>Cell</p></td><td><p></p></td></tr></tbody></table><p></p>';
 const doc=parseContent(template.content);
 const parts=makeParts(serializeContent(doc));
 const restored=parseContent(parseDoc(new Map(Object.entries(parts))));
 check(doc.eq(restored),'Model/XML round-trip'+(doc.eq(restored)?'':'\noriginal: '+JSON.stringify(doc.toJSON())+'\nrestored: '+JSON.stringify(restored.toJSON())));
 const pkg=await readPackage(await exportPackage(parts).arrayBuffer());
 check(overwriteAssessment(pkg,makeParts(serializeContent(parseContent(pkg.fragment)))).safe,'Canonical package accepted');
 pkg.names.add('word/comments.xml');check(!overwriteAssessment(pkg,parts).safe,'Unsupported part requires copy');
 const view=mountEditor(document.querySelector('#mount'),doc,createCommands(),()=>{});
 view.dispatch(view.state.tr.insertText('Edited ',1));
 check(view.state.doc.textContent.startsWith('Edited '),'Real editor transaction');
 formatting.undo(view.state,view.dispatch,view);check(view.state.doc.eq(doc),'Undo restores model');
 formatting.redo(view.state,view.dispatch,view);check(view.state.doc.textContent.startsWith('Edited '),'Redo restores edit');
 const edited=makeParts(serializeContent(view.state.doc));
 check(parseContent(parseDoc(new Map(Object.entries(edited)))).eq(view.state.doc),'Edited document round-trip');
 view.destroy();
 const original=new TextEncoder().encode('original').buffer;
 let stored=original, staged, closed=false;
 const mock={getFile:async()=>({arrayBuffer:async()=>stored}),isSameEntry:async other=>other===mock,createWritable:async()=>({write:async blob=>{staged=await blob.arrayBuffer()},close:async()=>{stored=staged;closed=true},abort:async()=>{}})};
 await writeFile(mock,exportPackage(edited),original);check(closed,'Writable close commits');
 check((await readPackage(stored)).files.has('word/document.xml'),'Saved bytes reopen');
 try{await chooseDestination(mock,mock,{safe:false},stored);throw Error('unsafe overwrite allowed')}catch(e){check(e.message.includes('different file'),'Unsafe original protected')}
 const root=await navigator.storage.getDirectory();
 const actual=await root.getFileHandle('roundtrip.docx',{create:true});
 try{
   const first=exportPackage(parts);
   await writeFile(actual,first);
   const originalBytes=await (await actual.getFile()).arrayBuffer();
   const expected=await chooseDestination(actual,actual,{safe:true},originalBytes);
   await writeFile(actual,exportPackage(edited),expected);
   const reopened=await readPackage(await (await actual.getFile()).arrayBuffer());
   check(parseContent(reopened.fragment).eq(parseContent(parseDoc(new Map(Object.entries(edited))))),'Native browser handle: write and reopen the same file');
   try{await writeFile(actual,first,originalBytes);throw Error('external modification allowed')}catch(e){check(e.message.includes('changed outside'),'Native browser handle: external modification protected')}
 }finally{await root.removeEntry('roundtrip.docx')}

 // Task #122: document schema, Markdown parsing, real transactions and DOCX mapping.
 const rich=markdownFragment('# Title\n#### Heading four\nText **bold** and *italic* and ==highlight== and ~~strike~~ and \x60code\x60 and [link](https://example.com).\n- parent\n  3. nested numbered\n    - [x] checked child\n    - [ ] unchecked child\n- sibling\n- [ ] task\n- [x] done\n> quoted\n---\n\x60\x60\x60js\nconst x = 1;\n  console.log(x);\n\x60\x60\x60');
 const richDoc=parseContent(rich);
 const richParts=makeParts(serializeContent(richDoc)),richBack=parseContent(parseDoc(new Map(Object.entries(richParts))));
 check(richDoc.eq(richBack),'Rich nested blocks/marks DOCX round-trip'+(richDoc.eq(richBack)?'':'\noriginal: '+JSON.stringify(richDoc.toJSON())+'\nrestored: '+JSON.stringify(richBack.toJSON())));
 let types=[],marks=[];
 richDoc.descendants(n=>{types.push(n.type.name);marks.push(...n.marks.map(m=>m.type.name))});
 check(['heading','bullet_list','ordered_list','task_list','horizontal_rule','code_block','blockquote'].every(t=>types.includes(t)),'Markdown creates structured blocks');
 check(['strong','em','highlight','strike','code','link'].every(t=>marks.includes(t)),'Markdown creates inline marks');
 check(!looksLikeMarkdown('ordinary_text_with_underscores')||!parseContent(markdownFragment('ordinary_text_with_underscores')).firstChild.firstChild.marks.length,'Ordinary underscore text remains plain');
 const html=sanitizeHTML('<p onclick="bad()"><b>bold</b><span style="font-style:italic;color:red">italic</span><a href="javascript:bad()">unsafe</a><img src="https://example.com/pixel"><script>bad()</script></p>');
 const rt=document.createElement('template');rt.innerHTML=html;
 const cleanDoc=parseContent(rt.content);
 check(!html.includes('javascript:')&&!html.includes('onclick')&&!html.includes('<img')&&!html.includes('<script')&&cleanDoc.textContent==='bolditalicunsafe','Rich HTML clipboard sanitisation');
 const additional=document.createElement('template');
 additional.innerHTML='<h6>Six</h6><p><sup>2</sup> <sub>3</sub> <mark>yellow</mark> <code>inline</code></p><blockquote><p>A</p></blockquote><blockquote><p>B</p></blockquote><ol start="4"><li><p>First</p><p>Continuation</p><ul><li><p>Nested</p></li></ul><p>More</p></li></ol>';
 const ad=parseContent(additional.content);
 check(ad.eq(parseContent(parseDoc(new Map(Object.entries(makeParts(serializeContent(ad))))))),'Additional marks, list continuations and separate quotes round-trip');
 const testMount=document.createElement('div');document.body.append(testMount);
 const bv=mountEditor(testMount,richDoc,createCommands(),()=>{});
 const rows=topBlocks(bv.state.doc),head=rows[0].from;
 toggleSection(bv,head);check(collapsedAt(bv.state,head)&&bv.dom.querySelector('.block-collapsed'),'Heading section collapses');
 toggleSection(bv,head);check(!collapsedAt(bv.state,head)&&!bv.dom.querySelector('.block-collapsed'),'Heading section expands');
 let taskPos=null;
 bv.state.doc.descendants((n,pos,parent)=>{if(taskPos===null&&n.type.name==='list_item'&&parent?.type.name==='task_list')taskPos=pos});
 const checked=bv.state.doc.nodeAt(taskPos).attrs.checked;
 toggleTask(bv,taskPos);check(bv.state.doc.nodeAt(taskPos).attrs.checked!==checked,'Checklist toggles via transaction');
 formatting.undo(bv.state,bv.dispatch,bv);check(bv.state.doc.nodeAt(taskPos).attrs.checked===checked,'Checklist undo');
 const beforeMove=bv.state.doc;
 selectBlock(bv,0);selectBlock(bv,1,true);check(bv.state.selection instanceof BlockSelection&&selectedBlocks(bv.state).length===2,'Multiple block selection');
 moveBlocks(bv.state,bv.dispatch,bv.state.doc.childCount);check(bv.state.doc.lastChild.type.name==='heading'&&selectedBlocks(bv.state).length===2,'Move selected blocks');
 formatting.undo(bv.state,bv.dispatch,bv);check(bv.state.doc.eq(beforeMove),'Undo block move');
 selectBlock(bv,0);duplicateBlocks(bv.state,bv.dispatch);check(bv.state.doc.childCount===beforeMove.childCount+1,'Duplicate block');
 deleteBlocks(bv.state,bv.dispatch);check(bv.state.doc.eq(beforeMove),'Delete selected duplicate');
 bv.destroy();testMount.remove();
 const inputMount=document.createElement('div');document.body.append(inputMount);
 const iv=mountEditor(inputMount,schema.topNodeType.createAndFill(),createCommands(),()=>{});
 function type(s){for(const c of s){const {from,to}=iv.state.selection;if(!markdownInput(iv,from,to,c))iv.dispatch(iv.state.tr.insertText(c,from,to))}}
 type('###### ');check(iv.state.doc.firstChild.type.name==='heading'&&iv.state.doc.firstChild.attrs.level===6,'Heading typing shortcut');
 formatting.undo(iv.state,iv.dispatch,iv);check(iv.state.doc.firstChild.textContent==='###### ','Undo restores literal Markdown');
 iv.updateState(stateFor(schema.topNodeType.createAndFill(),createCommands()));
 type('**bold**');check(iv.state.doc.textContent==='bold'&&iv.state.doc.firstChild.firstChild.marks[0].type.name==='strong','Bold typing shortcut does not prematurely convert italic');
 formatting.undo(iv.state,iv.dispatch,iv);check(iv.state.doc.textContent==='**bold**','Undo restores inline Markdown');
 iv.updateState(stateFor(schema.topNodeType.createAndFill(),createCommands()));
 type('- [x] ');check(iv.state.doc.firstChild.type.name==='task_list'&&iv.state.doc.firstChild.firstChild.attrs.checked,'Checklist typing shortcut');
 iv.updateState(stateFor(schema.topNodeType.createAndFill(),createCommands()));
 type('---');check(iv.state.doc.firstChild.type.name==='horizontal_rule','Divider typing shortcut');
 iv.updateState(stateFor(schema.topNodeType.createAndFill(),createCommands()));
 const clipboard=new DataTransfer();clipboard.setData('text/plain','## Pasted\n- [x] done\nText ==marked==');
 const paste=new ClipboardEvent('paste',{clipboardData:clipboard});
 iv.someProp('handlePaste',f=>f(iv,paste,null));
 check(iv.state.doc.firstChild.type.name==='heading'&&iv.state.doc.child(1).type.name==='task_list','Structured Markdown clipboard paste');

 iv.updateState(stateFor(schema.topNodeType.create(null,schema.nodes.paragraph.create(null,schema.text('before after'))),createCommands()));
 iv.dispatch(iv.state.tr.setSelection(TextSelection.create(iv.state.doc,8)));
 const inlineData=new DataTransfer();inlineData.setData('text/plain','**bold** ');
 iv.someProp('handlePaste',f=>f(iv,new ClipboardEvent('paste',{clipboardData:inlineData}),null));
 check(iv.state.doc.childCount===1&&iv.state.doc.textContent==='before bold after'&&iv.state.doc.firstChild.child(1).marks.some(m=>m.type.name==='strong'),'Inline Markdown paste stays within paragraph: '+JSON.stringify(iv.state.doc.toJSON()));
 iv.updateState(stateFor(schema.topNodeType.create(null,schema.nodes.heading.create({level:2},schema.text('Transform me'))),createCommands()));
 check(formatting.bullet(iv.state,iv.dispatch,iv)&&iv.state.doc.firstChild.type.name==='bullet_list'&&iv.state.doc.textContent==='Transform me','Transform heading into bullet list');
 check(formatting.checklist(iv.state,iv.dispatch,iv)&&iv.state.doc.firstChild.type.name==='task_list','Transform existing list into checklist');
 iv.destroy();inputMount.remove();

 document.body.dataset.testResult='pass';
}catch(e){out.textContent+=e.stack;document.body.dataset.testResult='fail'}
