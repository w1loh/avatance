import { execSync } from "node:child_process"
import { cpSync, mkdirSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const tauri = join(root, "src-tauri")
const resources = join(tauri, "resources")
const BUN = "1.5.0"
const version = execSync("bun --version", { encoding: "utf8" }).trim()
if (version !== BUN) throw new Error(`Bun ${BUN} が必要です（${version}）。`)
const pnpm = (args) => execSync(`pnpm ${args}`, { cwd: root, stdio: "inherit" })

process.env.AVATANCE_BUN_VERSION = BUN
pnpm("build")
pnpm("--filter @avatance/extension build")

rmSync(resources, { recursive: true, force: true })
mkdirSync(resources, { recursive: true })
execSync(`bun compile scripts/start.mjs --trim --outfile ${join(resources, "avatance-server.exe")}`, {
	cwd: root,
	stdio: "inherit",
})
cpSync(join(root, ".output", "licenses.json"), join(resources, "licenses.json"))
cpSync(join(root, "..", "extension", ".output", "chrome-mv3"), join(resources, "extension"), { recursive: true })
cpSync(join(root, "licenses", "bun.txt"), join(resources, "bun-LICENSE.txt"))

if (process.argv.includes("--resources-only")) process.exit(0)

const remap = [
	[join(root, "..", ".."), "avatance"],
	[process.env.CARGO_HOME ?? join(homedir(), ".cargo"), "cargo"],
	[process.env.RUSTUP_HOME ?? join(homedir(), ".rustup"), "rustup"],
	[homedir(), "home"],
]
const signed = process.env.TAURI_SIGNING_PRIVATE_KEY ? " --config src-tauri/tauri.updater.json" : ""
execSync(`pnpm exec tauri build${signed}`, {
	cwd: root,
	stdio: "inherit",
	env: {
		...process.env,
		CARGO_ENCODED_RUSTFLAGS: remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join("\x1f"),
	},
})
