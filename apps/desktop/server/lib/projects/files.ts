import { open, readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { parseJson } from "../json"
import { each } from "../pool"
import { metaGuid } from "../unitypackage"
import type { Scan } from "./judge"

export const READERS = 16

export async function walkAssets(root: string): Promise<string[]> {
	const files: string[] = []
	let level = [""]
	while (level.length) {
		const next: string[] = []
		await each(level, READERS, async (dir) => {
			for (const entry of await readdir(join(root, dir), { withFileTypes: true }).catch(() => [])) {
				if (entry.name.startsWith(".") || entry.name.endsWith("~") || entry.isSymbolicLink()) continue
				const path = dir ? `${dir}/${entry.name}` : entry.name
				if (entry.isDirectory()) next.push(path)
				else if (entry.isFile()) files.push(path)
			}
		})
		level = next
	}
	return files
}

export async function readGuid(path: string): Promise<string | undefined> {
	const file = await open(path).catch(() => null)
	if (!file) return
	try {
		const { buffer, bytesRead } = await file.read(Buffer.alloc(1024), 0, 1024, 0)
		return metaGuid(buffer.toString("utf8", 0, bytesRead))
	} catch {
	} finally {
		await file.close()
	}
}

export const readObject = async (path: string): Promise<Record<string, any> | null> => {
	try {
		const value = parseJson(await readFile(path, "utf8"))
		return value && typeof value === "object" ? value : null
	} catch {
		return null
	}
}

const authorOf = (value: unknown): { author?: string } => {
	const name = typeof value === "string" ? value : (value as { name?: unknown } | null)?.name
	return typeof name === "string" && name.trim() ? { author: name.trim().slice(0, 200) } : {}
}

const urlOf = (info: Record<string, any> | null): { url?: string } => {
	const url = [info?.homepage, info?.documentationUrl, info?.repository?.url ?? info?.repository, info?.author?.url]
		.filter((value) => typeof value === "string")
		.map((value: string) => value.replace(/^git\+/, "").replace(/\.git$/, ""))
		.find((value) => value.length <= 300 && /^https?:\/\/\S+$/.test(value))
	return url ? { url } : {}
}

export async function readPackages(root: string): Promise<Scan["packages"]> {
	const locked = (await readObject(join(root, "Packages", "vpm-manifest.json")))?.locked
	if (!locked || typeof locked !== "object") return []
	const packages = await Promise.all(
		Object.entries(locked as Record<string, any>).map(async ([name, value]) => {
			const info = /^[\w.-]+$/.test(name) ? await readObject(join(root, "Packages", name, "package.json")) : null
			return {
				name,
				displayName: String(info?.displayName ?? name),
				version: String(value?.version ?? info?.version ?? ""),
				...authorOf(info?.author),
				...urlOf(info),
			}
		}),
	)
	return packages.sort((a, b) => a.displayName.localeCompare(b.displayName, "ja", { numeric: true }))
}

export async function readGuids(project: string, watch: (total: number) => () => void): Promise<Map<string, string>> {
	const paths = (
		await Promise.all(
			["Packages", "Assets"].map(async (dir) =>
				(await walkAssets(join(project, dir))).filter((p) => p.endsWith(".meta")).map((p) => `${dir}/${p}`),
			),
		)
	).flat()
	const done = watch(paths.length)
	const guids = new Map<string, string>()
	await each(paths, READERS, async (path) => {
		const guid = await readGuid(join(project, path))
		if (guid && (path.startsWith("Packages/") || !guids.get(guid)?.startsWith("Packages/")))
			guids.set(guid, path.slice(0, -5))
		done()
	})
	return guids
}
