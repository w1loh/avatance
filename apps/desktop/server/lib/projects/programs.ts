import {
	AUTO_KINDS,
	POWER_KINDS,
	type AutoKind,
	type PowerKind,
	type ProgramFinding,
	type ProgramReport,
} from "../../../shared/types"
import type { Library } from "../library"

export interface Entry {
	hash: string
	entry: string | null
}

interface Found {
	path: string
	auto: AutoKind[]
	powers: PowerKind[]
}

const PROGRAM =
	"(a.path LIKE '%.cs' OR a.path LIKE '%.dll' OR a.path LIKE '%.so' OR a.path LIKE '%.dylib' OR a.path LIKE '%.rsp')"
const MAX_PATHS = 200

const read = (lib: Library, entries: Entry[]): Found[] =>
	lib
		.all(
			`SELECT DISTINCT a.path, p.auto, p.powers FROM asset_index a
      JOIN json_each(?) e ON e.value->>'hash' = a.hash AND (e.value->>'entry' IS NULL OR e.value->>'entry' = a.entry)
      LEFT JOIN programs p ON p.sha256 = a.sha256 WHERE ${PROGRAM} ORDER BY a.path`,
			JSON.stringify(entries),
		)
		.map(({ path, auto, powers }) => ({
			path,
			auto: JSON.parse(auto ?? "[]"),
			powers: JSON.parse(powers ?? "[]"),
		}))

const isOpaque = ({ path }: Found) => !/\.cs$/i.test(path)

export function programReport(lib: Library, entries: Entry[], before: Entry[]): ProgramReport | null {
	const found = read(lib, entries)
	if (!found.length) return null
	const old = before.length ? read(lib, before) : null
	const findings = <T extends AutoKind | PowerKind>(kinds: readonly T[], of: (found: Found) => T[]) =>
		kinds.flatMap((kind): ProgramFinding<T>[] => {
			const paths = found.filter((f) => of(f).includes(kind)).map((f) => f.path)
			const fresh = !!old && !old.some((f) => of(f).includes(kind))
			return paths.length ? [{ kind, count: paths.length, paths: paths.slice(0, MAX_PATHS), fresh }] : []
		})
	const opaque = found.filter(isOpaque).map((f) => f.path)
	return {
		total: found.length,
		auto: findings(AUTO_KINDS, (f) => f.auto),
		powers: findings(POWER_KINDS, (f) => f.powers),
		opaque: { count: opaque.length, paths: opaque.slice(0, MAX_PATHS), fresh: !!old && !old.some(isOpaque) },
	}
}
