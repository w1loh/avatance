import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { openFbx } from "../app/utils/fbx.ts"
import { LOOKS, PLACE_STEPS, UV_STEPS } from "../app/utils/mannequin.ts"
import { addBones, addMesh, finish, newBuilder } from "../app/utils/mesh.ts"
import { browser } from "./shots/browser.mjs"

const [fbxFolder, textureFolder] = process.argv.slice(2)
if (!textureFolder) throw new Error("茜犬の FBX と TEX のフォルダを指定してください。")
const OUT = fileURLToPath(new URL("../public/akane/", import.meta.url))
const PARTS = {
	Body: ["face", "hair"],
	SiroinoSotai_PC: ["body"],
	C_jacket: ["wear"],
	C_sandal: ["wear"],
	C_hairpin: ["wear"],
	Hair_ahoge: ["hair"],
	Hair_back: ["hair"],
	Hair_front: ["hair"],
	Hair_side: ["hair"],
	dog_ear: ["hair"],
}
const BLACK = /^(Hips|Spine|Chest|Breast|UpperLeg|LowerLeg)/
const CUT = {
	SiroinoSotai_PC: /^Toe/,
	C_jacket: /^(Name_tag|name_Metal_fittings|Metal_fittings|zipper_fittings\.\d+)$/,
}
const IMAGES = {
	face: ["EX3_Body1", 1024],
	body: ["EX3_Body2(SiroinoSotai)", 512],
	hair: ["EX3_hair", 1024],
	wear: ["EX3_clothes", 1024],
}

function readModel() {
	const fbx = openFbx(new Uint8Array(readFileSync(join(fbxFolder, "PC_akane.fbx"))))
	const out = newBuilder()
	const bones = addBones(out, fbx.bones, fbx.unit)
	for (const [name, materials] of Object.entries(PARTS)) {
		const mesh = fbx.meshes.find(({ path }) => path.at(-1) === name)
		if (!mesh) throw new Error(`${name} がありません。`)
		const names = mesh.materials.map((_, at) => materials[at])
		addMesh(out, { ...mesh, shapes: [] }, names, bones, fbx.unit)
	}
	return finish(out)
}

function trim({ bones, joints, weights, parts }) {
	const holder = (point) => {
		const own = [0, 1, 2, 3].map((k) => point * 4 + k).reduce((a, b) => (weights[b] > weights[a] ? b : a))
		return bones[joints[own]].name
	}
	const meshNames = Object.keys(PARTS)
	const kept = new Map(Object.keys(LOOKS).map((name) => [name, []]))
	for (const { name, mesh, points, uvs } of parts) {
		const cut = CUT[meshNames[mesh]]
		for (let at = 0; at < points.length; at += 3) {
			const corners = [0, 1, 2].map((k) => ({
				point: points[at + k],
				uv: [uvs[(at + k) * 2], uvs[(at + k) * 2 + 1]],
			}))
			const names = corners.map(({ point }) => holder(point))
			if (cut && names.every((held) => cut.test(held))) continue
			const black = name === "body" && names.every((held) => BLACK.test(held))
			kept.get(black ? "inner" : name).push(...corners)
		}
	}
	return kept
}

function renumber() {
	const places = new Map()
	return {
		keys: places,
		of: (key) => {
			if (!places.has(key)) places.set(key, places.size)
			return places.get(key)
		},
	}
}

function compact(model) {
	const points = renumber()
	const parts = [...trim(model)].map(([name, corners]) => {
		const textured = LOOKS[name].texture !== null
		const seats = renumber()
		const order = corners.map(({ point, uv }) => seats.of([points.of(point), ...(textured ? uv : [0, 0])].join()))
		const pairs = [...seats.keys.keys()].map((key) => key.split(",").map(Number))
		return { name, order, points: pairs.map(([point]) => point), uvs: pairs.flatMap(([, u, v]) => [u, v]) }
	})
	const old = [...points.keys.keys()]
	const { bones, joints, weights, lines, positions } = model
	const used = new Set()
	for (const point of old)
		for (let k = point * 4; k < point * 4 + 4; k++)
			for (let bone = weights[k] ? joints[k] : -1; bone >= 0; bone = bones[bone].parent) used.add(bone)
	const seats = new Map([...used].toSorted((a, b) => a - b).map((bone, seat) => [bone, seat]))
	const edges = []
	for (let i = 0; i < lines.length; i += 2) {
		const ends = [points.keys.get(lines[i]), points.keys.get(lines[i + 1])]
		if (ends.every((end) => end !== undefined)) edges.push(ends.toSorted((a, b) => a - b))
	}
	const column = (values, k) => old.map((point) => values[point * 4 + k])
	return {
		parts,
		bones: [...seats.keys()].map((bone) => ({ ...bones[bone], parent: seats.get(bones[bone].parent) ?? -1 })),
		edges: edges.toSorted(([a, b], [c, d]) => a - c || b - d),
		positions: old.flatMap((point) => [...positions.subarray(point * 3, point * 3 + 3)]),
		weights: [0, 1, 2, 3].map((k) => column(weights, k)),
		joints: [0, 1, 2, 3].map((k) =>
			old.map((point) => (weights[point * 4 + k] ? seats.get(joints[point * 4 + k]) : 0)),
		),
	}
}

const rounded = (value) => Math.round(value * 1e6) / 1e6
function rangeOf(values, width) {
	const axis = (k) => values.filter((_, i) => i % width === k)
	const ends = (pick) =>
		Array.from({ length: width }, (_, k) => rounded(axis(k).reduce((a, b) => pick(a, b), axis(k)[0] ?? 0)))
	return { min: ends(Math.min), max: ends(Math.max) }
}
const inSteps = (values, { min, max }, steps) =>
	values.map((value, i) => {
		const k = i % min.length
		return Math.round(((value - min[k]) / (max[k] - min[k] || 1)) * steps)
	})
const deltas = (values, width) => values.map((value, i) => value - (i < width ? 0 : values[i - width]))
function fresh(values) {
	let next = 0
	return values.map((value) => {
		const behind = next - value
		next = Math.max(next, value + 1)
		return behind
	})
}
function planes(values) {
	const folded = values.map((value) => (value < 0 ? -value * 2 - 1 : value * 2))
	if (folded.some((value) => value > 65_535)) throw new Error("値が大きすぎます。")
	return Buffer.from([...folded.map((value) => value & 255), ...folded.map((value) => value >> 8)])
}

function write({ parts, bones, edges, positions, joints, weights }) {
	if (bones.length > 256) throw new Error("骨が多すぎます。")
	const reach = rangeOf(positions, 3)
	const ranged = parts.map((part) => ({ ...part, range: rangeOf(part.uvs, 2) }))
	const header = {
		bones: bones.map((bone) => ({ ...bone, position: bone.position.map(rounded) })),
		...reach,
		points: positions.length / 3,
		lines: edges.length,
		parts: ranged.map(({ name, order, points, range }) => ({
			name,
			corners: order.length,
			pairs: points.length,
			...range,
		})),
	}
	const text = Buffer.from(JSON.stringify(header))
	const size = Buffer.alloc(4)
	size.writeUInt32LE(text.length)
	const data = Buffer.concat([
		size,
		text,
		planes(deltas(inSteps(positions, reach, PLACE_STEPS), 3)),
		Buffer.from(joints.flat()),
		Buffer.from(weights.flat()),
		planes(
			deltas(
				edges.map(([a]) => a),
				1,
			),
		),
		planes(edges.map(([a, b]) => b - a)),
		...ranged.flatMap(({ order, points, uvs, range }) => [
			planes(fresh(order)),
			planes(deltas(points, 1)),
			planes(deltas(inSteps(uvs, range, UV_STEPS), 2)),
		]),
	])
	writeFileSync(join(OUT, "model.bin"), gzipSync(data, { level: 9 }))
}

async function shrink() {
	const b = await browser()
	for (const [name, [file, size]] of Object.entries(IMAGES)) {
		const source = readFileSync(join(textureFolder, `${file}.png`)).toString("base64")
		const made = await b.run(`(async () => {
			const image = await createImageBitmap(await (await fetch("data:image/png;base64,${source}")).blob(), { resizeWidth: ${size}, resizeHeight: ${size}, resizeQuality: "high" })
			const canvas = document.createElement("canvas")
			canvas.width = canvas.height = ${size}
			canvas.getContext("2d").drawImage(image, 0, 0)
			return canvas.toDataURL("image/webp", 0.82)
		})()`)
		writeFileSync(join(OUT, `${name}.webp`), Buffer.from(made.split(",")[1], "base64"))
	}
	await b.close()
}

mkdirSync(OUT, { recursive: true })
write(compact(readModel()))
await shrink()
