import { readFileSync, statSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { compareVersions, isSemver, plainText } from "@avatance/shared"
import { parseJson } from "./json"

const CHECK_INTERVAL = 10_000
const local = (url: unknown) =>
	typeof url === "string" && URL.canParse(url) && ["127.0.0.1", "localhost"].includes(new URL(url).hostname)
const read = (file: string) => parseJson(readFileSync(file, "utf8"))

export interface Holder {
	key: string
	name: string
	version: string | null
}

export function repositoryNames(alcomDir: string): (vpmName: string) => Holder[] {
	let files = new Map<string, { stamp: string; name: string; url: string; packages: Map<string, string | null> }>()
	let checked = 0
	const paths = () => {
		const list = new Map(
			["official", "curated"].map((name) => [
				join(alcomDir, "Repos", `vrc-${name}.json`),
				`https://packages.vrchat.com/${name}`,
			]),
		)
		const { userRepos } = read(join(alcomDir, "settings.json"))
		for (const repo of Array.isArray(userRepos) ? userRepos : []) {
			const path = repo?.localPath
			if (typeof path === "string" && isAbsolute(path) && !path.startsWith("\\\\") && !local(repo.url))
				list.set(path, String(repo.url ?? path))
		}
		return list
	}
	const load = () => {
		if (Date.now() - checked < CHECK_INTERVAL) return
		checked = Date.now()
		const next: typeof files = new Map()
		let list: Map<string, string>
		try {
			list = paths()
		} catch {
			return
		}
		for (const [file, url] of list) {
			const known = files.get(file)
			try {
				const { size, mtimeMs } = statSync(file)
				const stamp = `${size}/${mtimeMs}`
				if (known?.stamp === stamp) {
					next.set(file, { ...known, url })
					continue
				}
				const { repo } = read(file)
				const packages = new Map(
					Object.entries(repo?.packages ?? {}).map(([name, entry]) => [name, latest(entry)]),
				)
				next.set(file, {
					stamp,
					name: plainText(String(repo?.name ?? "名称不明")).slice(0, 100),
					url,
					packages,
				})
			} catch {
				if (known) next.set(file, known)
			}
		}
		files = next
	}
	return (vpmName) => {
		load()
		return [...files.values()]
			.filter((f) => f.packages.has(vpmName))
			.map((f) => ({ key: f.url, name: f.name, version: f.packages.get(vpmName)! }))
	}
}

function latest(entry: unknown): string | null {
	const versions =
		(entry as { versions?: Record<string, Record<string, { yanked?: unknown }>> } | null)?.versions ?? {}
	return (
		Object.keys(versions)
			.filter((v) => isSemver(v) && !versions[v]?.["vrc-get"]?.yanked)
			.sort(compareVersions)
			.at(-1) ?? null
	)
}
