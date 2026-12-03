import { EditorView, basicSetup } from 'codemirror';
import { json } from '@codemirror/lang-json';
import { yaml } from '@codemirror/lang-yaml';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { keymap } from '@codemirror/view';

const colors = HighlightStyle.define([
  {tag: [tags.propertyName, tags.attributeName], color: 'var(--code-key)'},
  {tag: [tags.string, tags.special(tags.string)], color: 'var(--code-string)'},
  {tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--code-number)'},
  {tag: [tags.comment, tags.lineComment], color: 'var(--muted)', fontStyle: 'italic'},
  {tag: [tags.keyword, tags.meta, tags.labelName, tags.typeName, tags.variableName], color: 'var(--code-ref)'}
]);
const theme = EditorView.theme({
  '&': {height: '100%', backgroundColor:'var(--paper)', color:'var(--ink)', fontSize:'12px'},
  '.cm-scroller': {fontFamily:'ui-monospace,SFMono-Regular,Consolas,monospace', lineHeight:'1.55', overflow:'auto'},
  '.cm-content': {caretColor:'var(--ink)', padding:'10px 0'},
  '.cm-gutters': {backgroundColor:'var(--panel)', color:'var(--muted)', borderRight:'1px solid var(--line)'},
  '.cm-activeLine, .cm-activeLineGutter': {backgroundColor:'var(--code-active)'},
  '&.cm-focused': {outline:'none'},
  '.cm-cursor, .cm-dropCursor': {borderLeftColor:'var(--ink)'},
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {backgroundColor:'var(--code-selection)'}
});
export function sourceEditor(key, host, onInput, onApply) {
  let changing = false;
  const view = new EditorView({parent:host, doc:'', extensions:[
    keymap.of([{key:'Mod-Enter',run:()=>{onApply();return true;}}]),
    basicSetup, key==='json'?json():yaml(), syntaxHighlighting(colors), theme,
    EditorView.contentAttributes.of({'aria-label':key.toUpperCase()+' source',spellcheck:'false'}),
    EditorView.updateListener.of(u=>{if(u.docChanged&&!changing)onInput()})
  ]});
  return {
    get value(){return view.state.doc.toString()},
    set value(text){if(text===view.state.doc.toString())return;changing=true;try{view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text}})}finally{changing=false}}
  };
}
