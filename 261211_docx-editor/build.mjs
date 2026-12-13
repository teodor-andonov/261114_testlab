
import {build} from 'esbuild';
import {buildIcons} from './build-icons.mjs';
import {mkdir,readFile,writeFile,copyFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
await mkdir('build',{recursive:true});
await build({entryPoints:['app.js'],bundle:true,format:'esm',outfile:'build/app.js',target:'es2022',legalComments:'linked',minify:true});
let html=await readFile('index.html','utf8');
html=html.replace('<link rel="stylesheet" href="./editor.css">','<link rel="stylesheet" href="./editor.css"><link rel="stylesheet" href="./app.css">');
await writeFile('build/index.html',html);
for(const name of ['editor.css','print.css','testlab-theme.css','prototype.json','manifest.webmanifest','sw.js','icon.svg'])await copyFile(name,join('build',name));
await buildIcons();
const notices=[],runtimeLicenses=[];
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
async function scan(root){
  for(const entry of await readdir(root,{withFileTypes:true})){
    if(!entry.isDirectory()||entry.name.startsWith('.'))continue;
    const dir=join(root,entry.name);
    if(entry.name.startsWith('@')){await scan(dir);continue}
    try{
      const pkg=JSON.parse(await readFile(join(dir,'package.json'),'utf8'));
      const entry=lock.packages[dir.replaceAll('\\','/')];
      if(entry&&!entry.dev)runtimeLicenses.push({name:pkg.name,license:pkg.license});
      for(const name of await readdir(dir)){if(/^(licen[cs]e|notice|copying)(\.|$)/i.test(name)&&(await stat(join(dir,name))).isFile())notices.push(pkg.name+' '+pkg.version+' — '+name+'\n'+await readFile(join(dir,name),'utf8'))}
    }catch{}
  }
}
await scan('node_modules');
for(const [path,entry] of Object.entries(lock.packages)){if(path&&!entry.dev&&!/^(MIT|BSD-2-Clause|BSD-3-Clause|Apache-2.0)$/.test(entry.license||''))throw Error('Unexpected runtime licence: '+path+' '+entry.license)}
if(!runtimeLicenses.length||runtimeLicenses.some(p=>! /^(MIT|BSD-2-Clause|BSD-3-Clause|Apache-2.0)$/.test(p.license||'')||!notices.some(n=>n.startsWith(p.name+' '))))throw Error('Missing permissive runtime licence or notice');
console.log('Verified runtime licences: '+runtimeLicenses.map(p=>p.name+' '+p.license).join(', '));
await writeFile('build/THIRD_PARTY_NOTICES.txt',notices.join('\n\n'));
