
import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
await mkdir('build',{recursive:true});
await build({entryPoints:['app.js'],bundle:true,format:'esm',outfile:'build/app.js',target:'es2022',legalComments:'linked',minify:true});
let html=await readFile('index.html','utf8');
html=html.replace('<link rel="stylesheet" href="./editor.css">','<link rel="stylesheet" href="./editor.css"><link rel="stylesheet" href="./app.css">');
await writeFile('build/index.html',html);
for(const name of ['editor.css','testlab-theme.css','prototype.json'])await copyFile(name,join('build',name));
const notices=[];
async function scan(root){
  for(const entry of await readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory()||entry.name.startsWith('.'))continue;
    const dir=join(root,entry.name);
    if(entry.name.startsWith('@')){await scan(dir);continue}
    try{
      const pkg=JSON.parse(await readFile(join(dir,'package.json'),'utf8'));
      for(const name of await readdir(dir)){if(/^(licen[cs]e|notice|copying)(\.|$)/i.test(name)&&(await stat(join(dir,name))).isFile())notices.push(pkg.name+' '+pkg.version+' — '+name+'\n'+await readFile(join(dir,name),'utf8'))}
    }catch{}
  }
}
await scan('node_modules');await writeFile('build/THIRD_PARTY_NOTICES.txt',notices.join('\n\n'));
