
export const DOCX_TYPE='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const pickerTypes=[{description:'Word document',accept:{[DOCX_TYPE]:['.docx']}}];
export function sameBytes(a,b) {
  const x=new Uint8Array(a),y=new Uint8Array(b);
  return x.length===y.length&&x.every((v,i)=>v===y[i]);
}
export function docxName(title) {
  return (title.trim().replace(/\.docx$/i,'').replace(/[\\/:*?"<>|]/g,'_')||'Untitled')+'.docx';
}
export async function pickOpen(api=globalThis){
  if(!api.showOpenFilePicker)return null;
  const [handle]=await api.showOpenFilePicker({types:pickerTypes,multiple:false});
  return handle?{handle,file:await handle.getFile()}:null;
}
export async function pickSave(name,api=globalThis){
  if(!api.showSaveFilePicker)return null;
  return api.showSaveFilePicker({types:pickerTypes,suggestedName:docxName(name)});
}
export async function assertUnchanged(handle,baseline){
  const actual=await (await handle.getFile()).arrayBuffer();
  if(!sameBytes(actual,baseline))throw Error('The file changed outside this editor. Save a separate copy or reopen it.');
}
export async function writeFile(handle,blob,baseline=null){
  if(baseline!==null)await assertUnchanged(handle,baseline);
  const writable=await handle.createWritable();
  try {await writable.write(blob);await writable.close()}
  catch(error){try{await writable.abort()}catch{}throw error}
}
export async function chooseDestination(handle,original,assessment,baseline){
  if(!handle)return null;
  if(original&&(handle===original||await handle.isSameEntry(original))){
    if(!assessment.safe)throw Error('This document contains unsupported Word content. Choose a different file for the copy.');
    await assertUnchanged(original,baseline);return baseline;
  }
  return null;
}
