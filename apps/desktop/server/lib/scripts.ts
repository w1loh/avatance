import { readFile, stat } from "node:fs/promises"
import { posix } from "node:path"
import { UserError } from "./errors"
import { parseJson } from "./json"

const MAX_SOURCE = 8 * 1024 * 1024
const MAX_LIBRARY = 64 * 1024 * 1024
const MAX_ROOTS = 200
const ROOT_ONLY = /^(StreamingAssets|Editor Default Resources|Gizmos)(\/|$)/i
const LABELS = /\b(MenuItem|AddComponentMenu|CreateAssetMenu|CustomPropertyDrawer|Shader\.Find|ExecuteMenuItem)\b/
const hidden = (path: string) => path.split("/").some((name) => name.startsWith(".") || name.endsWith("~"))
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export function stripComments(text: string): string {
	const parts: string[] = []
	let at = 0
	while (true) {
		const start = text.indexOf("/*", at)
		const end = start < 0 ? -1 : text.indexOf("*/", start + 2)
		if (end < 0) break
		parts.push(text.slice(at, start))
		at = end + 2
	}
	return (parts.join("") + text.slice(at)).replace(/^[ \t]*\/\/.*$/gm, "")
}

export interface PackedFile {
	path: string
	file?: string
}

export async function checkScripts(all: PackedFile[]): Promise<void> {
	const files = all.filter((f) => f.file && !hidden(f.path))
	const of = (pattern: RegExp) => files.filter((f) => pattern.test(f.path))
	const sources = of(/\.cs$/i)
	const libraries = of(/\.dll$/i)
	if (!sources.length && !libraries.length) return
	const stop = (reason: string, path: string): never => {
		throw new UserError(`${reason}ため、Packages 導入は不可能です（${path}）。`)
	}

	const fixed = files.find((f) => ROOT_ONLY.test(f.path))
	if (fixed) stop("Assets 直下への配置が必須のフォルダを含む", fixed.path)

	const names = new Set<string>()
	const assemblies = new Map<string, boolean>()
	for (const { path, file } of of(/\.(asmdef|asmref)$/i)) {
		let test = false
		if (/\.asmdef$/i.test(path)) {
			try {
				const json = parseJson(await readFile(file!, "utf8"))
				const name = String(json.name ?? "").toLowerCase()
				if (!name || names.has(name)) throw new Error("name")
				names.add(name)
				test =
					/(^|\.)tests?$/.test(name) ||
					[json.defineConstraints, json.optionalUnityReferences, json.precompiledReferences]
						.flat()
						.some((v) => ["UNITY_INCLUDE_TESTS", "TestAssemblies", "nunit.framework.dll"].includes(v))
			} catch {
				stop("プログラムの定義ファイル（asmdef）が不正、または重複している", path)
			}
		}
		assemblies.set(posix.dirname(path).toLowerCase(), test)
	}
	const assemblyOf = (path: string): boolean | undefined => {
		for (let dir = posix.dirname(path).toLowerCase(); ; dir = posix.dirname(dir)) {
			if (assemblies.has(dir)) return assemblies.get(dir)
			if (dir === ".") return undefined
		}
	}
	for (const { path } of [...sources, ...of(/\.rsp$/i)]) {
		if (assemblyOf(path) === undefined) stop("定義ファイル（asmdef）のないプログラムを含む", path)
	}

	const folders = [...new Set(files.filter((f) => f.path.includes("/")).map((f) => f.path.split("/")[0]!))]
	if (!folders.length) return
	if (folders.length > MAX_ROOTS) stop("検査可能な数を超えるフォルダを含む", folders[MAX_ROOTS]!)
	const roots = folders.map(escape).join("|")
	const absolute = new RegExp(
		`Assets[/\\\\]+(?:${roots})(?:[/\\\\"'\\x00]|$)|["']Assets["']\\s*,\\s*@?["'](?:${roots})(?:[/\\\\"'])`,
		"i",
	)
	const relative = new RegExp(`["'][/\\\\]*(?:${roots})[/\\\\]`, "i")
	const embedded = new RegExp(`(?:^|[^\\w /\\\\-])[/\\\\]*(?:${roots})[/\\\\]`, "i")
	const read = async ({ path, file }: PackedFile, limit: number) => {
		if ((await stat(file!)).size > limit) stop("検査可能な大きさを超えるプログラムを含む", path)
		return readFile(file!)
	}
	for (const source of sources) {
		if (assemblyOf(source.path)) continue
		const text = stripComments((await read(source, MAX_SOURCE)).toString("utf8"))
		const lines = text.split("\n").filter((line) => !LABELS.test(line))
		if (absolute.test(text) || lines.some((line) => relative.test(line)))
			stop("Assets フォルダへの配置が前提のプログラムを含む", source.path)
	}
	for (const library of libraries) {
		if (assemblyOf(library.path)) continue
		const data = await read(library, MAX_LIBRARY)
		for (const text of [data.toString("utf16le"), data.subarray(1).toString("utf16le")]) {
			if (absolute.test(text) || embedded.test(text))
				stop("Assets フォルダへの配置が前提のプログラムを含む", library.path)
		}
	}
}
