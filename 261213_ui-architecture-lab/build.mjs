import {cp,mkdir,rm,mkdtemp,readFile,writeFile,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
const packages=[
 {name:"basecoat-css",version:"1.4.5",folder:"basecoat",files:["dist/basecoat.cdn.min.css","dist/js/all.min.js"]},
 {name:"franken-ui",version:"2.1.0",folder:"franken-ui",files:["dist/css/core.min.css","dist/js/core.iife.js"]}
];
await rm("build",{recursive:true,force:true});await mkdir("build");
for(const path of ["index.html","lab.mjs","lab.css","catalog.mjs","model.mjs","testlab-theme.css","assets","vendor","docs","README.md","REFERENCE.md","WEB_COMPONENTS.md"]){await cp(path,join("build",path),{recursive:true});}
const scratch=await mkdtemp(join(tmpdir(),"ui-lab-pack-")),manifest=[];
try{
 for(const item of packages){
   const packageDir=join(scratch,item.folder);await mkdir(packageDir);
   // Download the exact immutable npm version at build time. npm verifies tarball integrity.
   const [pack]=JSON.parse(execFileSync("npm",["pack",item.name+"@"+item.version,"--json","--ignore-scripts","--pack-destination",packageDir],{encoding:"utf8",timeout:120000}));
   execFileSync("tar",["-xzf",join(packageDir,pack.filename),"-C",packageDir]);
   const source=join(packageDir,"package"),destination=join("build","vendor",item.folder),meta=JSON.parse(await readFile(join(source,"package.json"),"utf8"));
   if(meta.name!==item.name||meta.version!==item.version||meta.license!=="MIT")throw Error("Unexpected package identity or licence: "+item.name);
   await mkdir(destination,{recursive:true});await cp(join(source,"package.json"),join(destination,"package.json"));
   let licence=false;
   for(const name of ["LICENSE","LICENSE.md","LICENSE.txt","license","license.md"]){try{await cp(join(source,name),join(destination,"LICENSE"));licence=true;break;}catch(e){if(e.code!=="ENOENT")throw e;}}
   if(!licence)throw Error("Missing licence for "+item.name);
   const assets=[];
   for(const path of item.files){const filename=path.split("/").pop(),data=await readFile(join(source,path));await writeFile(join(destination,filename),data);assets.push({file:filename,bytes:data.length,sha256:createHash("sha256").update(data).digest("hex")});}
   manifest.push({name:item.name,version:item.version,license:meta.license,integrity:pack.integrity,assets});
 }
 await writeFile("build/vendor/package-assets.json",JSON.stringify(manifest,null,2)+"\n");
 console.log(JSON.stringify(manifest,null,2));
}finally{await rm(scratch,{recursive:true,force:true});}
