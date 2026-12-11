import {shortcutFromEvent,formatShortcut} from './commands.js';
import {defaultStyles,normalizeStyles,paperSizes} from './document-styles.js';
import {findKey,searchDocument,navigateMatch,replaceMatches} from './find.js';
export function installPanels({view,registry,prefs,persistPrefs,applyPreferences,getStyles,setStyles,hideMenu,tell}){
  const $=id=>document.getElementById(id),panel=$('optionsPanel'),body=$('optionsBody'),heading=$('optionsTitle');
  let current=null,capturing=false,closing=false;
  function closeAll({focus=false}={}){
    if(!current||closing)return;closing=true;
    const was=current;current=null;capturing=false;panel.hidden=true;
    if(was==='find')searchDocument(view,'');
    closing=false;if(focus)view.focus();
  }
  function button(label,run,cls=''){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.className=cls;b.onclick=run;return b;
  }
  function label(text,control){const l=document.createElement('label');l.append(document.createTextNode(text),control);return l}
  function input(value,type='text',attrs={}){const n=document.createElement('input');n.type=type;n.value=value??'';Object.assign(n,attrs);return n}
  function section(title){const el=document.createElement('h3');el.textContent=title;body.append(el)}
  function line(...children){const r=document.createElement('div');r.className='option-row';r.append(...children);return r}
  function formGrid(){const g=document.createElement('div');g.className='option-grid';body.append(g);return g}
  function renderSettings(){
    const s=getStyles(),fields={};
    section('Document styles');
    const g=formGrid();
    const f=(id,name,value,attrs={})=>{const n=input(value,attrs.type||'number',attrs);n.dataset.field=id;fields[id]=n;g.append(label(name,n));return n};
    f('font','Font',s.font,{type:'text',maxLength:100});
    f('size','Text size (pt)',s.size,{min:6,max:72,step:.5});
    f('line','Line spacing',Math.round(s.line*1000)/1000,{min:.75,max:3,step:'any'});
    f('after','Paragraph spacing (pt)',s.after,{min:0,max:72,step:.05});
    section('Headings');
    const hg=formGrid();
    s.headings.forEach((size,i)=>{const n=input(size,'number',{min:6,max:96,step:.5});n.dataset.field='h'+(i+1);fields['h'+(i+1)]=n;hg.append(label('H'+(i+1)+' (pt)',n))});
    section('Word page layout');
    const pg=formGrid(),paper=document.createElement('select');
    const orientation=document.createElement('select');
    for(const v of ['Portrait','Landscape']){const o=document.createElement('option');o.textContent=v;o.value=v;orientation.append(o)}
    const dims=s.width>s.height?[s.height,s.width]:[s.width,s.height];
    const matched=Object.entries(paperSizes).find(([,v])=>v[0]===dims[0]&&v[1]===dims[1]);
    for(const v of [...Object.keys(paperSizes),'Custom']){const o=document.createElement('option');o.textContent=v;o.value=v;paper.append(o)}
    paper.value=matched?.[0]||'Custom';orientation.value=s.width>s.height?'Landscape':'Portrait';
    pg.append(label('Paper size',paper),label('Orientation',orientation));
    const width=input(s.width/1440,'number',{min:2,max:22,step:'any'}),height=input(s.height/1440,'number',{min:2,max:22,step:'any'});pg.append(label('Width (in)',width),label('Height (in)',height));
    function updatePaper(){if(paper.value==='Custom')return;let [w,h]=paperSizes[paper.value];if(orientation.value==='Landscape')[w,h]=[h,w];width.value=w/1440;height.value=h/1440}
    paper.onchange=updatePaper;orientation.onchange=()=>{if(paper.value==='Custom'){const old=width.value;width.value=height.value;height.value=old}else updatePaper()};width.oninput=height.oninput=()=>{paper.value='Custom'};
    for(const k of Object.keys(s.margins)){const n=input(s.margins[k]/1440,'number',{min:0,max:11,step:'any'});fields[k]=n;pg.append(label(k[0].toUpperCase()+k.slice(1)+' margin (in)',n))}
    const note=document.createElement('p');note.className='option-note';note.textContent='Paper and margins apply to the DOCX. The editor remains a continuous canvas.';body.append(note);
    const apply=button('Apply document styles',()=>{
      const all=[...Object.values(fields),width,height];if(all.some(n=>!n.checkValidity())){all.find(n=>!n.checkValidity()).reportValidity();return}
      const values=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,n.value]));
      setStyles(normalizeStyles({font:values.font,size:values.size,line:values.line,after:values.after,headings:s.headings.map((_,i)=>values['h'+(i+1)]),width:Number(width.value)*1440,height:Number(height.value)*1440,margins:Object.fromEntries(Object.keys(s.margins).map(k=>[k,Number(values[k])*1440]))}));tell('Document styles updated');
    },'option-primary');
    body.append(line(button('Reset styles',()=>{setStyles(defaultStyles);render()}),apply));
    section('Editor preferences');
    const ag=formGrid(),canvas=input(prefs.canvasWidth,'number',{min:440,max:1200,step:20});
    canvas.onchange=()=>{if(!canvas.checkValidity())return; prefs.canvasWidth=Number(canvas.value);applyPreferences();persistPrefs()};
    ag.append(label('Canvas width (px)',canvas));
    const outline=document.createElement('select');for(const [k,n] of [['true','Show'],['false','Hide']]){const o=document.createElement('option');o.value=k;o.textContent=n;outline.append(o)}
    outline.value=String(prefs.outline!==false);outline.onchange=()=>{prefs.outline=outline.value==='true';applyPreferences();persistPrefs()};ag.append(label('Desktop outline',outline));
    body.append(button('Reset editor preferences',()=>{prefs.canvasWidth=720;prefs.outline=true;applyPreferences();persistPrefs();render()}));
  }
  function renderShortcuts(){
    const search=input('','search',{placeholder:'Search commands…'});search.id='shortcutSearch';body.append(search);
    const note=document.createElement('p');note.className='option-note';note.textContent='Select a shortcut to record a new one. Escape cancels recording. Some system or browser shortcuts cannot be overridden.';body.append(note);
    const err=document.createElement('p');err.className='option-error';err.setAttribute('role','alert');body.append(err);
    const list=document.createElement('div');list.className='shortcut-list';body.append(list);
    function populate(){
      list.replaceChildren();
      const q=search.value.toLowerCase();
      for(const c of registry.list().filter(c=>c.label.toLowerCase().includes(q))){
        const row=document.createElement('div');row.className='shortcut-row';row.dataset.command=c.id;
        const name=document.createElement('span');name.textContent=c.label;
        const record=button(formatShortcut(c.key),()=>{capturing=true;record.textContent='Press keys…';record.focus()});record.className='shortcut-key';record.setAttribute('aria-label','Change shortcut for '+c.label);
        record.onkeydown=e=>{
          if(!capturing)return;e.preventDefault();e.stopPropagation();
          if(e.key==='Escape'){capturing=false;record.textContent=formatShortcut(registry.key(c.id));return}
          if(['Shift','Control','Alt','Meta','AltGraph'].includes(e.key))return;
          const key=shortcutFromEvent(e);
          try{if(!key)throw Error('Use a modifier or function key.');registry.assign(c.id,key);persistPrefs();err.textContent='';capturing=false;populate()}
          catch(error){err.textContent=error.message;capturing=false;record.textContent=formatShortcut(registry.key(c.id))}
        };
        record.onblur=()=>{if(capturing){capturing=false;record.textContent=formatShortcut(registry.key(c.id))}};
        const clear=button('×',()=>{registry.assign(c.id,null);persistPrefs();populate()});clear.title='Clear shortcut';clear.setAttribute('aria-label','Clear shortcut for '+c.label);
        const reset=button('↺',()=>{try{registry.reset(c.id);persistPrefs();err.textContent='';populate()}catch(error){err.textContent=error.message}});reset.title='Restore default';reset.setAttribute('aria-label','Reset shortcut for '+c.label);
        row.append(name,record,clear,reset);list.append(row);
      }
    }
    search.oninput=populate;populate();
    body.append(button('Restore all defaults',()=>{registry.reset();persistPrefs();err.textContent='';populate()},'option-primary'));search.focus({preventScroll:true});
  }
  function renderFind(){
    const find=input('','search',{placeholder:'Find…'});find.id='findQuery';find.setAttribute('aria-label','Find text');
    const replace=input('','text',{placeholder:'Replace with…'});replace.id='replaceQuery';replace.setAttribute('aria-label','Replacement text');
    const match=document.createElement('input');match.type='checkbox';match.id='findCase';
    const count=document.createElement('span');count.id='findCount';count.className='quiet';
    function run(){searchDocument(view,find.value,match.checked);if(find.value)navigateMatch(view);find.focus({preventScroll:true})}
    find.oninput=run;match.onchange=run;
    function move(delta){navigateMatch(view,delta);find.focus({preventScroll:true})}
    find.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();move(e.shiftKey?-1:1)}};
    body.append(find,line(count,button('↑',()=>move(-1)),button('↓',()=>move(1))),label('Match case',match),replace,line(button('Replace',()=>replaceMatches(view,replace.value)),button('Replace all',()=>replaceMatches(view,replace.value,true))));
    updateFind();find.focus({preventScroll:true});
  }
  function render(){body.replaceChildren();heading.textContent={settings:'Settings',shortcuts:'Keyboard shortcuts',find:'Find / replace'}[current];if(current==='settings')renderSettings();if(current==='shortcuts')renderShortcuts();if(current==='find')renderFind()}
  function open(name){
    if(current===name){closeAll({focus:true});return}
    closeAll();hideMenu();$('format').hidden=true;$('richBar').hidden=true;
    current=name;panel.hidden=false;panel.dataset.panel=name;render();
  }
  function updateFind(){
    if(current!=='find')return;const f=findKey.getState(view.state),count=$('findCount');
    if(count)count.textContent=f.matches.length?(f.index+1)+' / '+f.matches.length+' matches':f.query?'No matches':'No search';
  }
  $('optionsClose').onclick=()=>closeAll({focus:true});
  document.addEventListener('pointerdown',e=>{if(current&&!panel.contains(e.target)&&!e.target.closest('#settingsButton,#shortcutsButton,#commands,#findButton'))closeAll()});
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'&&!capturing){e.preventDefault();closeAll({focus:true})}});
  return {open,closeAll,updateFind,active:()=>current,isCapturing:()=>capturing};
}
