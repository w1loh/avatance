import type { AvatarLoad, SyncedParameter } from "../../shared/types"
import type { FileMesh } from "./model-file"

export interface MeshStat {
	triangles: number
	slots: number
	skinned: boolean
	copies: number
}

export interface ModelStats {
	meshes: MeshStat[]
	synced: SyncedParameter[]
	dynamic: boolean
	missing: number
}

export interface StatSource {
	id: string
	stats: ModelStats
	shown?: boolean[]
}

export const SYNC_LIMIT = 256

export const statOf = ({ order, skin, shapes }: FileMesh, triangles: number, slots = 0, copies = 1): MeshStat => ({
	triangles,
	slots: Math.max(order.length, slots),
	skinned: !!skin || shapes.length > 0,
	copies,
})

export const countLabel = (value: number, open: unknown) => `${value.toLocaleString("ja-JP")}${open ? "〜" : ""}`
export const loadLabels = ({ triangles, missing, bits, dynamic }: AvatarLoad) => [
	`${countLabel(triangles, missing)}ポリゴン`,
	`同期 ${countLabel(bits, dynamic)}ビット`,
]

const sum = <T>(list: T[], of: (item: T) => number) => list.reduce((total, item) => total + of(item), 0)

export function totalStats(sources: StatSource[]): AvatarLoad {
	const meshes = sources.flatMap(({ stats, shown }) =>
		stats.meshes.map((mesh, i) => ({ ...mesh, shown: shown?.[i] !== false })),
	)
	const bits = new Map<string, number>()
	for (const { id, stats } of sources)
		for (const { name, own, bits: size } of stats.synced) {
			const key = own ? `${id}\0${name}` : name
			bits.set(key, Math.max(bits.get(key) ?? 0, size))
		}
	return {
		triangles: sum(meshes, (m) => m.triangles * m.copies),
		visible: sum(meshes, (m) => (m.shown ? m.triangles * m.copies : 0)),
		skinned: sum(meshes, (m) => (m.skinned ? m.copies : 0)),
		basic: sum(meshes, (m) => (m.skinned ? 0 : m.copies)),
		slots: sum(meshes, (m) => m.slots * m.copies),
		bits: sum([...bits.values()], (size) => size),
		missing: sum(sources, ({ stats }) => stats.missing),
		dynamic: sources.some(({ stats }) => stats.dynamic),
	}
}

const RANKS = ["Excellent", "Good", "Medium", "Poor"] as const
const LIMITS = {
	triangles: { pc: [32_000, 70_000, 70_000, 70_000], mobile: [7500, 10_000, 15_000, 20_000] },
	skinned: { pc: [1, 2, 8, 16], mobile: [1, 1, 2, 2] },
	basic: { pc: [4, 8, 16, 24], mobile: [1, 1, 2, 2] },
	slots: { pc: [4, 8, 16, 32], mobile: [1, 1, 2, 4] },
}
export type RankedStat = keyof typeof LIMITS

export const rankOf = (stat: RankedStat, platform: "pc" | "mobile", value: number) =>
	RANKS[LIMITS[stat][platform].findIndex((limit) => value <= limit)] ?? "Very Poor"
