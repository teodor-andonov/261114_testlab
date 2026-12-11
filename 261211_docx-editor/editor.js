
import {Schema,DOMParser as PMParser,DOMSerializer} from 'prosemirror-model';
import {EditorState} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {schema as basic} from 'prosemirror-schema-basic';
import {addListNodes,wrapInList,splitListItem,liftListItem,sinkListItem} from 'prosemirror-schema-list';
import {tableNodes,tableEditing,goToNextCell} from 'prosemirror-tables';
import {history,undo,redo} from 'prosemirror-history';
import {keymap} from 'prosemirror-keymap';
import {baseKeymap,toggleMark,setBlockType,wrapIn,lift,chainCommands} from 'prosemirror-commands';
const nodes=addListNodes(basic.spec.nodes.remove('image').remove('code_block').remove('horizontal_rule'),'paragraph block*','block').append(tableNodes({tableGroup:'block',cellContent:'block+'}));
const marks=basic.spec.marks.remove('link').remove('code').append({
  underline:{parseDOM:[{tag:'u'},{style:'text-decoration=underline'}],toDOM:()=>['u',0]},
  strike:{parseDOM:[{tag:'s'},{tag:'strike'},{tag:'del'},{style:'text-decoration=line-through'}],toDOM:()=>['s',0]}
});
export const schema=new Schema({nodes,marks});
export function parseContent(fragment){
  const box=document.createElement('div');box.append(fragment.cloneNode(true));
  return PMParser.fromSchema(schema).parse(box);
}
export function serializeContent(doc){
  const box=document.createElement('div');
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
  return box;
}
function addTable(state,dispatch){
  const {table,table_row,table_cell,table_header,paragraph}=schema.nodes;
  const rows=[table_row.create(null,[table_header.create(null,paragraph.create(null,schema.text('Column 1'))),table_header.create(null,paragraph.create(null,schema.text('Column 2')))]),table_row.create(null,[table_cell.createAndFill(),table_cell.createAndFill()])];
  if(dispatch)dispatch(state.tr.replaceSelectionWith(table.create(null,rows)).scrollIntoView());return true;
}
export const formatting={
  bold:toggleMark(schema.marks.strong),italic:toggleMark(schema.marks.em),
  underline:toggleMark(schema.marks.underline),strikeThrough:toggleMark(schema.marks.strike),
  p:setBlockType(schema.nodes.paragraph),h1:setBlockType(schema.nodes.heading,{level:1}),
  h2:setBlockType(schema.nodes.heading,{level:2}),h3:setBlockType(schema.nodes.heading,{level:3}),
  quote:chainCommands(wrapIn(schema.nodes.blockquote),lift),
  bullet:wrapInList(schema.nodes.bullet_list),number:wrapInList(schema.nodes.ordered_list),
  table:addTable,undo,redo
};
export function stateFor(doc,commands){
  return EditorState.create({schema,doc,plugins:[
    history(),keymap(commands.keys()),keymap({
      'Enter':splitListItem(schema.nodes.list_item),
      'Tab':chainCommands(goToNextCell(1),sinkListItem(schema.nodes.list_item)),
      'Shift-Tab':chainCommands(goToNextCell(-1),liftListItem(schema.nodes.list_item))
    }),keymap(baseKeymap),tableEditing()
  ]});
}
export function mountEditor(element,doc,commands,onChange){
  const view=new EditorView(element,{
    state:stateFor(doc,commands),
    attributes:{class:'editor',role:'textbox','aria-multiline':'true','aria-label':'Document content',spellcheck:'true'},
    dispatchTransaction(tr){
      const next=view.state.apply(tr);view.updateState(next);onChange(tr.docChanged);
    }
  });
  return view;
}
