import { execSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const tauri = join(root, "src-tauri")
const resources = join(tauri, "resources")
const NODE = { version: "26.15.1", sha256: "b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e" }
const runtime = join(tauri, "target", `node-${NODE.version}.exe`)
const verified = (data) => createHash("sha256").update(data).digest("hex") === NODE.sha256
if (!existsSync(runtime) || !verified(readFileSync(runtime))) {
	const response = await fetch(`https://nodejs.org/dist/v${NODE.version}/win-x64/node.exe`)
	const data = Buffer.from(await response.arrayBuffer())
	if (!response.ok || !verified(data)) throw new Error("Node.js の取得に失敗しました。")
	mkdirSync(join(tauri, "target"), { recursive: true })
	writeFileSync(runtime, data)
}
const pnpm = (args) => execSync(`pnpm ${args}`, { cwd: root, stdio: "inherit" })

process.env.AVATANCE_NODE_VERSION = NODE.version
pnpm("build")
pnpm("--filter @avatance/extension build")

rmSync(resources, { recursive: true, force: true })
mkdirSync(join(resources, "app", "scripts"), { recursive: true })
cpSync(join(root, ".output"), join(resources, "app", ".output"), {
	recursive: true,
	dereference: true,
	filter: (path) => !path.endsWith(".map") && !path.endsWith("nitro.json"),
})
cpSync(join(root, "scripts", "start.mjs"), join(resources, "app", "scripts", "start.mjs"))
cpSync(join(root, "..", "extension", ".output", "chrome-mv3"), join(resources, "extension"), { recursive: true })
cpSync(runtime, join(resources, "node.exe"))
cpSync(join(root, "licenses", "node.txt"), join(resources, "node-LICENSE.txt"))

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
