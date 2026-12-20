import { byContent, byGuid, type Filter } from "../fingerprint"

const REWRITTEN =
	/\.(mat|prefab|asset|controller|overridecontroller|anim|mask|unity|playable|rendertexture|physicmaterial|cubemap|flare|guiskin|fontsettings|shadervariants|spriteatlas|preset|lighting)$/i

export interface Asset {
	guid: string
	entry: string
	path?: string
	size: number
	sha256: string
}
export interface Candidate {
	releaseId: string
	packageId: string
	assets: Asset[]
	filter?: Filter
}
export interface Found {
	guid: string
	path: string
	size: number
	sha256: string | null
}
export interface Extra {
	path: string
	size: number
	sha256: string
}
export interface ItemFile {
	path: string
	guid: string
	size: number
	state: "same" | "changed" | "mixed" | "missing"
}
export interface Judged {
	packageId: string
	releaseIds: string[]
	state: "installed" | "partial"
	present: number
	total: number
	changed: number
	mixed: number
	mismatch: number
	size: number
	entries: string[]
	folders: string[]
	unowned: boolean
}
export interface Scan {
	items: Judged[]
	shared: number
	packages: { name: string; displayName: string; version: string; author?: string }[]
	unknown: { name: string; files: number }[]
	placed: { folder: string; files: number }[]
}

export const group = <T, K>(list: T[], key: (item: T) => K) => {
	const map = new Map<K, T[]>()
	for (const item of list) {
		const known = map.get(key(item))
		if (known) known.push(item)
		else map.set(key(item), [item])
	}
	return map
}

const top = (path: string) => path.split("/").slice(0, -1)[0] ?? ""
const fixedOf = <T extends { path: string }>(list: T[]) => list.filter((f) => !REWRITTEN.test(f.path))

type Piece = Found | Extra
const isFound = (f: Piece): f is Found => "guid" in f

export function judge(
	candidates: Candidate[],
	found: Found[],
	extras: Extra[] = [],
): { items: Judged[]; files: Map<string, ItemFile[]>; shared: number } {
	const here = new Map(found.map((f) => [f.guid, f]))
	const owners = new Map<string, Set<string>>()
	for (const { packageId, assets } of candidates) {
		for (const { guid } of assets) owners.set(guid, (owners.get(guid) ?? new Set()).add(packageId))
	}
	const items: Judged[] = []
	const placed = new Map<string, ItemFile[]>()
	const covered = new Set<string>()
	for (const [packageId, releases] of group(candidates, (c) => c.packageId)) {
		const known = new Set(releases.flatMap((r) => r.assets.map((a) => a.guid)))
		const mine = found.filter((f) => known.has(f.guid))
		const folders = new Set(mine.map((f) => top(f.path)))
		const loose = extras.filter((e) => folders.has(top(e.path)))
		const fixedLoose = fixedOf(loose).length
		const matcher = (release: Candidate) => {
			const { filter } = release
			if (filter)
				return (f: Piece) =>
					isFound(f) ? !!f.sha256 && filter.has(byGuid(f.guid, f.sha256)) : filter.has(byContent(f.sha256))
			const hashes = new Map(
				[...group(release.assets, (a) => a.guid)].map(([guid, assets]) => [
					guid,
					new Set(assets.map((a) => a.sha256)),
				]),
			)
			const contents = new Set(release.assets.map((a) => a.sha256))
			return (f: Piece) => (isFound(f) ? !!hashes.get(f.guid)?.has(f.sha256 ?? "") : contents.has(f.sha256))
		}
		const matchers = new Map(releases.map((r) => [r, matcher(r)]))
		const scored = releases.flatMap((release) => {
			const match = matchers.get(release)!
			if (release.filter) {
				const hits = mine.filter(match)
				const extra = loose.filter(match)
				const count = hits.length + extra.length
				if (!count) return []
				const fixedHits = fixedOf(hits).length + fixedOf(extra).length
				const total = Math.max(release.filter.count, count)
				const installed = count * 2 >= release.filter.count
				return [
					{
						release,
						pieces: [...mine, ...extra] as Piece[],
						score: [
							Number(installed),
							fixedHits,
							fixedHits - fixedOf(mine).length - fixedLoose,
							count,
							count / total,
							0,
						],
						base: {
							state: installed ? ("installed" as const) : ("partial" as const),
							total,
							entries: [] as string[],
							unowned: true,
						},
						missing: [] as ItemFile[],
					},
				]
			}
			const entries = [...group(release.assets, (a) => a.entry)].map(([entry, assets]) => {
				const guids = new Set(assets.map((a) => a.guid))
				return { entry, guids, present: [...guids].filter((g) => here.has(g)).length }
			})
			const installed = entries.filter((e) => e.present && e.present * 2 >= e.guids.size)
			const used = installed.length ? installed : entries.filter((e) => e.present)
			const guids = new Set(used.flatMap((e) => [...e.guids]))
			const present = [...guids].filter((g) => here.has(g)).map((g) => here.get(g)!)
			if (!present.length || (!installed.length && !present.some((f) => owners.get(f.guid)!.size === 1)))
				return []
			const extra = loose.filter(match)
			const byGuidOf = new Map(release.assets.map((a) => [a.guid, a]))
			const same = present.filter(match)
			const fixed = fixedOf(present)
			const fixedSame = fixedOf(same).length + fixedOf(extra).length
			return [
				{
					release,
					pieces: [...present, ...extra] as Piece[],
					score: [
						Number(installed.length > 0),
						fixedSame,
						fixedSame - fixed.length - fixedLoose,
						same.length + extra.length,
						present.length / guids.size,
						1,
					],
					base: {
						state: installed.length ? ("installed" as const) : ("partial" as const),
						total: guids.size,
						entries: used.map((e) => e.entry),
						unowned: false,
					},
					missing: [...guids]
						.filter((g) => !here.has(g))
						.flatMap((g) => byGuidOf.get(g) ?? [])
						.map((a): ItemFile => ({
							path: (a.path ?? "").replace(/^Assets\//, ""),
							guid: a.guid,
							size: a.size,
							state: "missing",
						})),
				},
			]
		})
		if (!scored.length) continue
		const order = (a: (typeof scored)[0], b: (typeof scored)[0]) =>
			a.score.map((n, i) => b.score[i]! - n).find(Boolean) ?? 0
		scored.sort(order)
		const best = scored.filter((s) => !order(scored[0]!, s))
		const { release, pieces, base, missing } = best[0]!
		const match = matchers.get(release)!
		const others = releases.filter((r) => r !== release).map((r) => matchers.get(r)!)
		const files: ItemFile[] = pieces.map((f) => ({
			path: f.path,
			guid: isFound(f) ? f.guid : "",
			size: f.size,
			state: match(f) ? "same" : others.some((m) => m(f)) ? "mixed" : "changed",
		}))
		for (const f of pieces) if (isFound(f)) covered.add(f.guid)
		const count = (state: ItemFile["state"]) => files.filter((f) => f.state === state).length
		items.push({
			packageId,
			releaseIds: best.map((s) => s.release.releaseId),
			...base,
			present: files.length,
			total: Math.max(base.total, files.length),
			changed: count("changed"),
			mixed: count("mixed"),
			mismatch: fixedOf(files.filter((f) => f.state === "changed")).length,
			size: files.reduce((n, f) => n + f.size, 0),
			folders: [...new Set(files.map((f) => top(f.path)))].sort(),
		})
		placed.set(packageId, [...files, ...missing])
	}
	return { items, files: placed, shared: found.filter((f) => !covered.has(f.guid)).length }
}
