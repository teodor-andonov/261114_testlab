import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('build',{recursive:true});
for (const file of ['index.html','app.js','model.js','sample.js','style.css','testlab-theme.css']) await copyFile(file,'build/'+file);
