import { execFileSync, execSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const tauri = join(root, "src-tauri")
const resources = join(tauri, "resources")
const BUN = {
	version: "1.5.0",
	name: "bun-windows-x64-baseline",
	sha256: "b6f2774ac46a886adfc51882b1246fb2bc7ea54eda23de045877c09c65990238",
}
const archive = join(tauri, "target", `${BUN.name}-${BUN.version}.zip`)
const runtime = join(tauri, "target", `${BUN.name}-${BUN.version}`, BUN.name, "bun.exe")
const verified = (data) => createHash("sha256").update(data).digest("hex") === BUN.sha256
if (!existsSync(archive) || !verified(readFileSync(archive))) {
	const response = await fetch(`https://github.com/oven-sh/bun/releases/download/bun-v${BUN.version}/${BUN.name}.zip`)
	const data = Buffer.from(await response.arrayBuffer())
	if (!response.ok || !verified(data)) throw new Error("Bun の取得に失敗しました。")
	mkdirSync(join(tauri, "target"), { recursive: true })
	writeFileSync(archive, data)
	rmSync(join(runtime, "..", ".."), { recursive: true, force: true })
}
if (!existsSync(runtime)) {
	mkdirSync(join(runtime, "..", ".."), { recursive: true })
	execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), [
		"-xf",
		archive,
		"-C",
		join(runtime, "..", ".."),
	])
}
const pnpm = (args) => execSync(`pnpm ${args}`, { cwd: root, stdio: "inherit" })

process.env.AVATANCE_BUN_VERSION = BUN.version
pnpm("build")
pnpm("--filter @avatance/extension build")

rmSync(resources, { recursive: true, force: true })
mkdirSync(resources, { recursive: true })
execFileSync(runtime, ["compile", "scripts/start.mjs", "--trim", "--outfile", join(resources, "avatance-server.exe")], {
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
