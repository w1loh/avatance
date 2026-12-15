export function normalizeVersion(label: string): string | null {
	const match = label
		.trim()
		.normalize("NFKC")
		.match(/^(?:v(?:er(?:sion)?)?\.?\s*)?(\d+)(?:[._](\d+))?(?:[._](\d+))?$/i)
	if (!match) return null
	const parts = [match[1], match[2] ?? "0", match[3] ?? "0"].map(Number)
	return parts.every(Number.isSafeInteger) ? parts.join(".") : null
}

export const isPlainVersion = (value: string): boolean =>
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value) &&
	value.split(".").every((p) => Number.isSafeInteger(Number(p)))

export const isSemver = (value: string): boolean =>
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/.test(
		value,
	)

export function compareVersions(a: string, b: string): number {
	const split = (value: string) => {
		const [core = "", ...rest] = value.split("+")[0]!.split("-")
		return { nums: core.split(".").map(Number), pre: rest.join("-") }
	}
	const x = split(a)
	const y = split(b)
	for (let i = 0; i < 3; i++) {
		const diff = (x.nums[i] ?? 0) - (y.nums[i] ?? 0)
		if (diff) return Math.sign(diff)
	}
	if (x.pre === y.pre) return 0
	if (!x.pre) return 1
	if (!y.pre) return -1
	const p = x.pre.split(".")
	const q = y.pre.split(".")
	for (let i = 0; i < Math.max(p.length, q.length); i++) {
		if (p[i] === undefined) return -1
		if (q[i] === undefined) return 1
		if (p[i] === q[i]) continue
		const pn = /^\d+$/.test(p[i]!)
		const qn = /^\d+$/.test(q[i]!)
		if (pn && qn) return Math.sign(Number(p[i]) - Number(q[i]))
		if (pn !== qn) return pn ? -1 : 1
		return p[i]! < q[i]! ? -1 : 1
	}
	return 0
}

export function nextPatch(version: string, used: Iterable<string>): string {
	const taken = new Set(used)
	const [major, minor, patch] = version.split(/[-+]/)[0]!.split(".").map(Number) as [number, number, number]
	let next = patch + 1
	while (taken.has(`${major}.${minor}.${next}`)) next++
	return `${major}.${minor}.${next}`
}

function comparator(token: string): ((v: string) => boolean)[] {
	const match = token.match(
		/^(\^|~|>=|<=|>|<|=)?v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(-[0-9A-Za-z.-]+)?$/,
	)
	if (!match) return [() => false]
	const [, op = "", ...rest] = match
	const parts = rest.slice(0, 3).map((p) => (p === undefined || /^[xX*]$/.test(p) ? null : Number(p)))
	const pre = rest[3] ?? ""
	const known = parts.findIndex((p) => p === null)
	const fixed = known === -1 ? 3 : known
	const base = `${parts.map((p) => p ?? 0).join(".")}${pre}`
	const at = (v: string) => compareVersions(v, base)
	const bump = (index: number) =>
		parts.map((p, i) => (i < index ? (p ?? 0) : i === index ? (p ?? 0) + 1 : 0)).join(".") + "-0"
	if (op === "^") {
		const lead = parts.findIndex((p) => p)
		const index = lead === -1 || lead >= fixed ? Math.max(fixed - 1, 0) : lead
		return [(v) => at(v) >= 0, (v) => compareVersions(v, bump(index)) < 0]
	}
	if (op === "~") return [(v) => at(v) >= 0, (v) => compareVersions(v, bump(fixed >= 2 ? 1 : 0)) < 0]
	if (op === ">=") return [(v) => at(v) >= 0]
	if (op === ">") return [(v) => at(v) > 0]
	if (op === "<=") return [(v) => at(v) <= 0]
	if (op === "<") return [(v) => at(v) < 0]
	if (fixed === 0) return [() => true]
	if (fixed < 3) return [(v) => at(v) >= 0, (v) => compareVersions(v, bump(fixed - 1)) < 0]
	return [(v) => at(v) === 0]
}

export function satisfies(version: string, range: string): boolean {
	return range.split("||").some((part) => {
		const tokens = part
			.trim()
			.replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1")
			.split(/\s+/)
			.filter(Boolean)
		return (tokens.length ? tokens : ["*"]).every((t) => comparator(t).every((check) => check(version)))
	})
}
