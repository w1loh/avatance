import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { UNIT } from "../app/utils/recording.ts"

const FPS = 30
const CLIPS = {
	idle: "Idle_Loop",
	talk: "Idle_Talking_Loop",
	fold: "Idle_FoldArms_Loop",
	phone: "Idle_TalkingPhone_Loop",
	walk: "Walk_Loop",
	formal: "Walk_Formal_Loop",
	jog: "Jog_Fwd_Loop",
	dance: "Dance_Loop",
	sit: "Sitting_Idle_Loop",
	chat: "Sitting_Talking_Loop",
	crouch: "Crouch_Idle_Loop",
}
const BONES = { hips: "pelvis", spine: "spine_01", chest: "spine_03", neck: "neck_01", head: "Head" }
const LIMBS = {
	shoulder: "clavicle",
	upperArm: "upperarm",
	lowerArm: "lowerarm",
	hand: "hand",
	upperLeg: "thigh",
	lowerLeg: "calf",
	foot: "foot",
}
for (const side of ["L", "R"])
	for (const [role, bone] of Object.entries(LIMBS)) BONES[role + side] = `${bone}_${side.toLowerCase()}`
const ROLES = Object.keys(BONES)

const times = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
	aw * bx + ax * bw + ay * bz - az * by,
	aw * by - ax * bz + ay * bw + az * bx,
	aw * bz + ax * by - ay * bx + az * bw,
	aw * bw - ax * bx - ay * by - az * bz,
]
const inverse = ([x, y, z, w]) => [-x, -y, -z, w]
const turn = (q, v) => times(times(q, [...v, 0]), inverse(q)).slice(0, 3)
const minus = (a, b) => a.map((v, i) => v - b[i])
const unit = (v) => v.map((n) => n / Math.hypot(...v))

function open(path) {
	const file = readFileSync(path)
	const size = file.readUInt32LE(12)
	const gltf = JSON.parse(file.toString("utf8", 20, 20 + size))
	const body = file.subarray(28 + size)
	const parents = new Map(gltf.nodes.flatMap((node, i) => (node.children ?? []).map((child) => [child, i])))
	const read = (index) => {
		const { bufferView, byteOffset = 0, count, type, componentType } = gltf.accessors[index]
		if (componentType !== 5126) throw new Error("対応していない形式です。")
		const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]
		const start = (gltf.bufferViews[bufferView].byteOffset ?? 0) + byteOffset
		return Array.from({ length: count }, (_, i) =>
			Array.from({ length: width }, (_, k) => body.readFloatLE(start + (i * width + k) * 4)),
		)
	}
	return (name) => {
		const animation = gltf.animations.find((a) => a.name === name)
		if (!animation) return null
		const tracks = new Map(
			animation.channels.map(({ sampler, target }) => {
				const { input, output } = animation.samplers[sampler]
				return [`${target.node}/${target.path}`, { keys: read(input).flat(), values: read(output) }]
			}),
		)
		const at = (node, path, time, rest) => {
			const track = tracks.get(`${node}/${path}`)
			if (!track) return gltf.nodes[node][path] ?? rest
			const after = track.keys.findIndex((key) => key >= time - 1e-4)
			if (after <= 0) return track.values.at(after)
			const [from, to] = [track.keys[after - 1], track.keys[after]]
			const [a, b] = [track.values[after - 1], track.values[after]]
			const sign = path === "rotation" && a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1
			const mixed = a.map((v, i) => v + (b[i] * sign - v) * ((time - from) / (to - from)))
			return path === "rotation" ? unit(mixed) : mixed
		}
		const world = (node, time) => {
			const own = {
				position: at(node, "translation", time, [0, 0, 0]),
				rotation: at(node, "rotation", time, [0, 0, 0, 1]),
			}
			if (!parents.has(node)) return own
			const above = world(parents.get(node), time)
			return {
				position: turn(above.rotation, own.position).map((v, i) => v + above.position[i]),
				rotation: times(above.rotation, own.rotation),
			}
		}
		const nodes = ROLES.map((role) => gltf.nodes.findIndex((node) => node.name === BONES[role]))
		const length = Math.max(...[...tracks.values()].map(({ keys }) => keys.at(-1)))
		return {
			length,
			pose: (time) => Object.fromEntries(nodes.map((node, i) => [ROLES[i], world(node, time)])),
		}
	}
}

const libraries = process.argv.slice(2).map(open)
if (!libraries.length) throw new Error("UAL1_Standard.glb と UAL2_Standard.glb の場所を指定してください。")
const rest = libraries[0]("A_TPose").pose(0)
const between = (from, to) => minus(rest[to].position, rest[from].position)
const leg = Math.hypot(...between("upperLegL", "lowerLegL")) + Math.hypot(...between("lowerLegL", "footL"))
const limbs = Object.fromEntries(
	["L", "R"].flatMap((side) =>
		[
			["upperArm", "lowerArm"],
			["lowerArm", "hand"],
			["upperLeg", "lowerLeg"],
			["lowerLeg", "foot"],
		].map(([from, to]) => [
			from + side,
			unit(between(from + side, to + side)).map((v) => Math.round(v * 1e4) / 1e4),
		]),
	),
)

const clips = Object.fromEntries(
	Object.entries(CLIPS).map(([id, name]) => {
		const clip = libraries.map((find) => find(name)).find(Boolean)
		if (!clip) throw new Error(`${name} がありません。`)
		const frames = Math.round(clip.length * FPS) + 1
		const values = Array.from({ length: frames }, (_, i) => {
			const pose = clip.pose((i / (frames - 1)) * clip.length)
			return [
				...minus(pose.hips.position, rest.hips.position).map((v) => (v / leg) * UNIT),
				...ROLES.flatMap((role) =>
					unit(times(pose[role].rotation, inverse(rest[role].rotation))).map((v) => v * 32767),
				),
			]
		}).flat()
		const data = Buffer.from(Int16Array.from(values, Math.round).buffer).toString("base64")
		return [id, { length: Math.round(clip.length * 1e4) / 1e4, frames, data }]
	}),
)
const out = fileURLToPath(new URL("../app/assets/motions.json", import.meta.url))
writeFileSync(out, `${JSON.stringify({ roles: ROLES, limbs, clips })}\n`)
console.log(
	Object.entries(clips)
		.map(([id, { length }]) => `${id} ${length}`)
		.join("、"),
	limbs,
)
