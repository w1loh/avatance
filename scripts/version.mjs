import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const FILES = [
	["apps/desktop/package.json", /("version":\s*")[^"]+/],
	["apps/extension/package.json", /("version":\s*")[^"]+/],
	["packages/shared/package.json", /("version":\s*")[^"]+/],
	["apps/desktop/src-tauri/Cargo.toml", /^(version = ")[^"]+/m],
	["apps/desktop/src-tauri/Cargo.lock", /(name = "avatance"\r?\nversion = ")[^"]+/],
]

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
for (const [path, pattern] of FILES) {
	const file = join(root, path)
	const text = readFileSync(file, "utf8")
	if (!pattern.test(text)) throw new Error(`${path} にバージョンが見つかりません。`)
	writeFileSync(file, text.replace(pattern, `$1${version}`))
}
execFileSync("git", ["add", "--", ...FILES.map(([path]) => path)], { cwd: root })
