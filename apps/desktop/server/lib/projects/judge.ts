import { byContent, byGuid, type Filter } from "../fingerprint"
import { distinct } from "./variants"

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
	productId: string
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
	packages: { name: string; displayName: string; version: string; author?: string; url?: string }[]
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

type Matcher = (f: Piece) => boolean

interface Scored {
	release: Candidate
	pieces: Piece[]
	score: number[]
	base: Pick<Judged, "state" | "total" | "entries" | "unowned">
	missing: ItemFile[]
}

interface Placed {
	here: Map<string, Found>
	mine: Found[]
	loose: Extra[]
	sole: (guid: string) => boolean
}

function matcher({ filter, assets }: Candidate): Matcher {
	if (filter)
		return (f) =>
			isFound(f) ? !!f.sha256 && filter.has(byGuid(f.guid, f.sha256)) : filter.has(byContent(f.sha256))
	const hashes = new Map(
		[...group(assets, (a) => a.guid)].map(([guid, list]) => [guid, new Set(list.map((a) => a.sha256))]),
	)
	const contents = new Set(assets.map((a) => a.sha256))
	return (f) => (isFound(f) ? !!hashes.get(f.guid)?.has(f.sha256 ?? "") : contents.has(f.sha256))
}

function scoreFilter(release: Candidate, filter: Filter, match: Matcher, { mine, loose }: Placed): Scored | null {
	const hits = mine.filter(match)
	const extra = loose.filter(match)
	const count = hits.length + extra.length
	if (!count) return null
	const fixedHits = fixedOf(hits).length + fixedOf(extra).length
	const total = Math.max(filter.count, count)
	const installed = count * 2 >= filter.count
	return {
		release,
		pieces: [...mine, ...extra],
		score: [
			Number(installed),
			fixedHits,
			fixedHits - fixedOf(mine).length - fixedOf(loose).length,
			count,
			count / total,
			0,
		],
		base: { state: installed ? "installed" : "partial", total, entries: [], unowned: true },
		missing: [],
	}
}

function usedEntries(assets: Asset[], here: Placed["here"]) {
	const entries = [...group(assets, (a) => a.entry)]
		.map(([entry, list]) => {
			const guids = new Set(list.map((a) => a.guid))
			const same = new Set(list.filter((a) => here.get(a.guid)?.sha256 === a.sha256).map((a) => a.guid))
			return {
				entry,
				guids,
				present: new Set([...guids].filter((g) => here.has(g))),
				unmatched: guids.size - same.size,
			}
		})
		.filter((e) => e.present.size)
	const installed = entries.filter((e) => e.present.size * 2 >= e.guids.size)
	return { installed: installed.length > 0, used: distinct(installed.length ? installed : entries) }
}

function scoreAssets(release: Candidate, match: Matcher, { here, loose, sole }: Placed): Scored | null {
	const { installed, used } = usedEntries(release.assets, here)
	const guids = [...new Set(used.flatMap((e) => [...e.guids]))]
	const present = guids.flatMap((g) => here.get(g) ?? [])
	if (!present.length || (!installed && !present.some((f) => sole(f.guid)))) return null
	const extra = loose.filter(match)
	const assetOf = new Map(release.assets.map((a) => [a.guid, a]))
	const same = present.filter(match)
	const fixedSame = fixedOf(same).length + fixedOf(extra).length
	return {
		release,
		pieces: [...present, ...extra],
		score: [
			Number(installed),
			fixedSame,
			fixedSame - fixedOf(present).length - fixedOf(loose).length,
			same.length + extra.length,
			present.length / guids.length,
			1,
		],
		base: {
			state: installed ? "installed" : "partial",
			total: guids.length,
			entries: used.map((e) => e.entry),
			unowned: false,
		},
		missing: guids
			.filter((g) => !here.has(g))
			.flatMap((g) => assetOf.get(g) ?? [])
			.map((a) => ({
				path: (a.path ?? "").replace(/^Assets\//, ""),
				guid: a.guid,
				size: a.size,
				state: "missing",
			})),
	}
}

const byScore = (a: Scored, b: Scored) => a.score.map((n, i) => b.score[i]! - n).find(Boolean) ?? 0

function judgePackage(packageId: string, releases: Candidate[], placed: Placed) {
	const matchers = new Map(releases.map((r) => [r, matcher(r)]))
	const scored = releases
		.flatMap((r) => {
			const match = matchers.get(r)!
			return (r.filter ? scoreFilter(r, r.filter, match, placed) : scoreAssets(r, match, placed)) ?? []
		})
		.sort(byScore)
	if (!scored.length) return null
	const best = scored.filter((s) => !byScore(scored[0]!, s))
	const { release, pieces, base, missing } = best[0]!
	const match = matchers.get(release)!
	const others = releases.filter((r) => r !== release).map((r) => matchers.get(r)!)
	const files: ItemFile[] = pieces.map((f) => ({
		path: f.path,
		guid: isFound(f) ? f.guid : "",
		size: f.size,
		state: match(f) ? "same" : others.some((m) => m(f)) ? "mixed" : "changed",
	}))
	const states = group(files, (f) => f.state)
	const changed = states.get("changed") ?? []
	const total = Math.max(base.total, files.length)
	const item: Judged = {
		packageId,
		releaseIds: best.map((s) => s.release.releaseId),
		...base,
		present: files.length,
		total,
		changed: changed.length,
		mixed: states.get("mixed")?.length ?? 0,
		mismatch: fixedOf(changed).length,
		size: files.reduce((n, f) => n + f.size, 0),
		folders: [...new Set(files.map((f) => top(f.path)))].sort(),
	}
	return {
		productId: release.productId,
		item,
		files: [...files, ...missing],
		present: new Set(files.map((f) => f.path)),
		unmatched: total - (states.get("same")?.length ?? 0),
	}
}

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
	const sole = (guid: string) => owners.get(guid)!.size === 1
	const judged = [...group(candidates, (c) => c.packageId)].flatMap(([packageId, releases]) => {
		const known = new Set(releases.flatMap((r) => r.assets.map((a) => a.guid)))
		const mine = found.filter((f) => known.has(f.guid))
		const folders = new Set(mine.map((f) => top(f.path)))
		const loose = extras.filter((e) => folders.has(top(e.path)))
		return judgePackage(packageId, releases, { here, mine, loose, sole }) ?? []
	})
	const variants = [...group(judged, (j) => j.productId).values()]
	const kept = new Set(variants.flatMap((list) => distinct(list)))
	const shown = judged.filter((j) => kept.has(j))
	const covered = new Set(shown.flatMap((j) => j.files.map((f) => f.guid)))
	return {
		items: shown.map((j) => j.item),
		files: new Map(shown.map((j) => [j.item.packageId, j.files])),
		shared: found.filter((f) => !covered.has(f.guid)).length,
	}
}
