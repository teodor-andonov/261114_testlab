import { readdirSync, readFileSync } from "node:fs"
const css = readdirSync("build/assets").filter(p=>p.endsWith(".css")).map(p=>readFileSync("build/assets/"+p,"utf8")).join("\n")
for (const token of [".inline-flex",".select-none",".whitespace-nowrap",".shadow-xs"]) {
  if(!css.includes(token)) throw new Error("Missing shadcn utility: "+token+"; check Tailwind source detection")
}
console.log("shadcn component utility CSS present")
