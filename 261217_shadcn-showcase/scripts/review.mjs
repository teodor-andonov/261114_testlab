import { createServer } from "node:http"
import { mkdirSync, readFileSync, existsSync, statSync, writeFileSync } from "node:fs"
import { resolve, extname, sep } from "node:path"
import { spawnSync } from "node:child_process"
import { chromium } from "playwright"

if (!process.env.CI && !process.argv.includes("--local")) process.exit(0)
const out = resolve("build/review")
mkdirSync(out,{recursive:true})
const summary={screenshots:[],errors:[]}
let browser, server
try {
  if (process.env.CI) {
    const install=spawnSync("npx",["--no-install","playwright","install","chromium"],{stdio:"inherit"})
    if(install.status!==0)throw new Error("Chromium installation failed")
  }
  const root=resolve("build")
  const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".woff2":"font/woff2",".json":"application/json",".png":"image/png"}
  server=createServer((req,res)=>{
    const path=resolve(root,"."+decodeURIComponent(new URL(req.url,"http://localhost").pathname))
    if(path!==root&&!path.startsWith(root+sep)){res.writeHead(403);return res.end()}
    const file=existsSync(path)&&statSync(path).isDirectory()?resolve(path,"index.html"):path
    if(!existsSync(file)){res.writeHead(404);return res.end()}
    res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream")
    res.end(readFileSync(file))
  })
  await new Promise(r=>server.listen(0,"127.0.0.1",r))
  browser=await chromium.launch({headless:true})
  const url="http://127.0.0.1:"+server.address().port+"/"
  for(const [mode,viewport,theme] of [
    ["desktop",{width:1440,height:1000},"light"],
    ["mobile",{width:390,height:844},"light"],
    ["dark",{width:1440,height:1000},"dark"]
  ]){
    const page=await browser.newPage({viewport,colorScheme:theme,deviceScaleFactor:1})
    page.on("pageerror",e=>summary.errors.push(mode+": "+e.message))
    for(const tab of ["landing","project","blog","cad","dashboard"]){
      await page.goto(url+"#"+tab)
      await page.getByRole("tab",{name:tab==="cad"?"CAD":tab[0].toUpperCase()+tab.slice(1),exact:true}).waitFor({state:"visible"})
      await page.getByRole("tab",{name:tab==="cad"?"CAD":tab[0].toUpperCase()+tab.slice(1),exact:true}).click()
      await page.evaluate(()=>document.fonts.ready)
      await page.waitForTimeout(500)
      const filename=mode+"-"+tab+".png"
      await page.screenshot({path:resolve(out,filename),animations:"disabled"})
      summary.screenshots.push(filename)
    }
    await page.close()
  }
} catch(e) {
  summary.errors.push(String(e))
  console.warn("Screenshot review incomplete:",e)
} finally {
  await browser?.close()
  server?.close()
  writeFileSync(resolve(out,"report.json"),JSON.stringify(summary,null,2))
  console.log("Screenshot review:",JSON.stringify(summary))
}
