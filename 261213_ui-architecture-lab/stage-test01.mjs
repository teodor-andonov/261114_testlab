import {cp,mkdir,rm,readFile,symlink,realpath} from "node:fs/promises";
import {dirname,resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
export async function stageTest01(){
  const target=resolve(".test01-work"),map=JSON.parse(await readFile("01-test/source-map.json","utf8"));
  await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
  for(const [original,source] of Object.entries(map)){const dest=join(target,original);await mkdir(dirname(dest),{recursive:true});await cp(source,dest);}
  await cp("package.json",join(target,"package.json"));
  try{await cp("package-lock.json",join(target,"package-lock.json"))}catch(e){if(e.code!=="ENOENT")throw e}
  try{const deps=await realpath("node_modules");await symlink(deps,join(target,"node_modules"),process.platform==="win32"?"junction":"dir")}catch(e){if(e.code!=="ENOENT")throw e}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await stageTest01();
