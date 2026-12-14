import {cp,mkdir,writeFile,readFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {execFileSync} from "node:child_process";
import {build as bundle} from "esbuild";
export async function buildTest02(){
 const out="build/02-test";
 await cp("02-test",out,{recursive:true});
 const sdk=out+"/03-ui-sdk/vendor/ui-sdk";await mkdir(sdk,{recursive:true});await cp("build/01-test/vendor/ui-sdk",sdk,{recursive:true});
 const sdkHtml=out+"/03-ui-sdk/index.html";await writeFile(sdkHtml,(await readFile(sdkHtml,"utf8")).replace("../../01-test/vendor/ui-sdk/web.js","vendor/ui-sdk/web.js"));
 const result=await bundle({entryPoints:["02-test/shared/viewer.mjs"],outfile:out+"/shared/viewer.bundle.mjs",bundle:true,format:"esm",minify:true,legalComments:"linked",metafile:true});await writeFile(out+"/shared/viewer-build.json",JSON.stringify(result.metafile,null,2));
 const aliases={name:"shadcn-registry",setup(api){api.onResolve({filter:/^cn$/},()=>({path:resolve("02-test/05-shadcn/vendor/helpers.jsx")}));api.onResolve({filter:/^@\/app\/.*icon-placeholder$/},()=>({path:resolve("02-test/05-shadcn/vendor/helpers.jsx")}));api.onResolve({filter:/^@\/registry\/bases\/radix\/ui\//},({path})=>({path:resolve("02-test/05-shadcn/vendor/radix",path.split("/").at(-1)+".tsx")}));}};
 const shadcn=await bundle({entryPoints:["02-test/05-shadcn/app.jsx"],outfile:out+"/05-shadcn/app.bundle.mjs",bundle:true,format:"esm",jsx:"automatic",minify:true,external:["../shared/viewer.bundle.mjs"],define:{"process.env.NODE_ENV":JSON.stringify("production")},legalComments:"linked",plugins:[aliases],metafile:true});
 await writeFile(out+"/05-shadcn/build-metadata.json",JSON.stringify(shadcn.metafile,null,2));
 execFileSync(process.platform==="win32"?"npm.cmd":"npm",["exec","--offline","--","tailwindcss","-i","02-test/05-shadcn/style.input.css","-o",out+"/05-shadcn/style.css","--minify"],{stdio:"inherit"});
 for(const name of ["three","radix-ui","react","react-dom","cmdk","react-resizable-panels","lucide-react","tailwindcss","tw-animate-css"]){const dst=out+"/shared/licenses/"+name;await mkdir(dst,{recursive:true});await cp(join("node_modules",name,"package.json"),dst+"/package.json");for(const filename of ["LICENSE","LICENSE.md","LICENSE.txt","license"]){try{await cp(join("node_modules",name,filename),dst+"/LICENSE");break}catch(e){if(e.code!=="ENOENT")throw e}}}
 console.log("Test 02: five independently rendered workspaces built.");
}
