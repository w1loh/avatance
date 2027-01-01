import type { PackedRecording } from "../../shared/types"
import type { Role } from "./humanoid"
import { fromQuaternion, type Mat, type Vec } from "./matrix"

interface Source {
	roles: string[]
	limbs: Record<string, number[]>
	clips: Record<string, Pick<PackedRecording, "length" | "frames" | "data">>
}

export interface Take {
	length: number
	frames: number
	values: Int16Array
}

export interface Recording {
	roles: Role[]
	limbs: Partial<Record<Role, Vec>>
	takes: Map<string, Take>
}

export interface Snapshot {
	hips: Vec
	turns: Map<Role, Mat>
}

export const UNIT = 8192
const CHUNK = 8192

function takeOf({ length, frames, data }: Source["clips"][string]): Take {
	const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
	return { length, frames, values: new Int16Array(bytes.buffer) }
}

export const readRecording = ({ roles, limbs, clips }: Source): Recording => ({
	roles: roles as Role[],
	limbs: limbs as Recording["limbs"],
	takes: new Map(Object.entries(clips).map(([id, clip]) => [id, takeOf(clip)])),
})

export const unpack = (id: string, { roles, limbs, ...clip }: PackedRecording): Recording =>
	readRecording({ roles, limbs, clips: { [id]: clip } })

export function pack({ roles, limbs, takes }: Recording): PackedRecording {
	const [{ length, frames, values }] = [...takes.values()] as [Take]
	const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength)
	let text = ""
	for (let i = 0; i < bytes.length; i += CHUNK) text += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
	return { roles, limbs, length, frames, data: btoa(text) }
}

function once<T>(open: () => Promise<T>): () => Promise<T> {
	let opened: Promise<T> | undefined
	return () => {
		opened ??= open().catch((error) => {
			opened = undefined
			throw error
		})
		return opened
	}
}

export const loadRecording = once(async () => readRecording((await import("../assets/motions.json")).default))
const openKayKit = once(async () => {
	const file: Record<string, PackedRecording> = (await import("../assets/kaykit.json")).default
	return new Map(Object.entries(file).map(([id, packed]) => [id, unpack(id, packed)]))
})
export const loadKayKit = async (id: string) => (await openKayKit()).get(id)!

export function snapshot({ roles }: Recording, { length, frames, values }: Take, time: number): Snapshot {
	const at = ((time % length) / length) * (frames - 1)
	const width = values.length / frames
	const from = Math.floor(at) * width
	const to = Math.min(Math.floor(at) + 1, frames - 1) * width
	const share = at % 1
	const mix = (i: number, sign = 1) => values[from + i]! * (1 - share) + values[to + i]! * share * sign
	const turns = roles.map((role, r): [Role, Mat] => {
		const start = 3 + r * 4
		const parts = [0, 1, 2, 3].map((k) => start + k)
		const near = parts.reduce((sum, i) => sum + values[from + i]! * values[to + i]!, 0)
		const mixed = parts.map((i) => mix(i, near < 0 ? -1 : 1))
		const size = Math.hypot(...mixed)
		return [role, fromQuaternion(mixed.map((v) => v / size) as [number, number, number, number])]
	})
	return { hips: [mix(0) / UNIT, mix(1) / UNIT, mix(2) / UNIT], turns: new Map(turns) }
}
