import { existsSync } from "node:fs"
import { spawnSync } from "node:child_process"
const items = ["button","badge","card","tabs","input","label","accordion","dialog","table","slider","checkbox","switch","chart","separator","avatar","progress","textarea","dropdown-menu","tooltip"]
items.push("sidebar", "resizable", "breadcrumb", "navigation-menu", "aspect-ratio")
const missing = items.filter(item => !existsSync("src/components/ui/" + item + ".tsx"))
if (!existsSync("app/dashboard/page.tsx")) missing.push("dashboard-01")
if (missing.length) {
  const cli = process.platform === "win32" ? "npx.cmd" : "npx"
  const result = spawnSync(cli, ["--no-install","shadcn","add", ...missing, "--yes","--overwrite"], { stdio: "inherit", shell: process.platform === "win32" })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
  if (items.some(item => !existsSync("src/components/ui/" + item + ".tsx"))) throw new Error("Official shadcn registry installation incomplete")
}
