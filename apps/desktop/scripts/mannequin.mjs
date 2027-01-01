import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { openFbx } from "../app/utils/fbx.ts"
import { addBones, addMesh, finish, newBuilder } from "../app/utils/mesh.ts"
import { browser } from "./shots/browser.mjs"

const [fbxFolder, textureFolder] = process.argv.slice(2)
if (!textureFolder) throw new Error("茜犬の FBX と TEX のフォルダを指定してください。")
const OUT = fileURLToPath(new URL("../public/akane/", import.meta.url))
const SIZE = 1024
const STEPS = 65_535
const PARTS = {
	Body: ["face", "hair"],
	SiroinoSotai_PC: ["body"],
	C_inner: ["inner"],
	C_jacket: ["wear"],
	C_armcover: ["wear"],
	C_legcover: ["wear"],
	C_legring: ["wear"],
	C_sandal: ["wear"],
	C_hairpin: ["wear"],
	Hair_ahoge: ["hair"],
	Hair_back: ["hair"],
	Hair_front: ["hair"],
	Hair_side: ["hair"],
	dog_ear: ["hair"],
}
const COVERED = /^(hips|spine|chest|upper_?chest|breast|butt|upper_?leg|thigh)/i
const IMAGES = {
	face: "EX3_Body1",
	body: "EX3_Body2(SiroinoSotai)",
	hair: "EX3_hair",
	wear: "EX3_clothes",
}

const to = (min, max, value) => Math.round(((value - min) / (max - min || 1)) * STEPS)
const bytesOf = (values) => Buffer.from(values.buffer, values.byteOffset, values.byteLength)
const steps = (values, width) => bytesOf(Uint16Array.from(values, (v, i) => v - (i < width ? 0 : values[i - width])))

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
	return cover(finish(out))
}

function cover(model) {
	const { bones, joints, weights } = model
	const covered = (point) => {
		const own = [0, 1, 2, 3].map((k) => point * 4 + k).reduce((a, b) => (weights[b] > weights[a] ? b : a))
		return COVERED.test(bones[joints[own]].name)
	}
	const parts = model.parts.flatMap((part) => {
		if (part.name !== "body") return [part]
		const corners = Array.from(part.points, (_, i) => i - (i % 3))
		const hidden = corners.map((first) => [0, 1, 2].every((k) => covered(part.points[first + k])))
		const pick = (name, want) => ({
			...part,
			name,
			points: part.points.filter((_, i) => hidden[i] === want),
			uvs: part.uvs.filter((_, i) => hidden[i >> 1] === want),
		})
		return [pick("body", false), pick("inner", true)]
	})
	return { ...model, parts }
}

function write(model) {
	const { bones, min, max, positions, joints, weights, lines, meshes } = model
	if (positions.length / 3 > STEPS + 1 || bones.length > 256) throw new Error("モデルが大きすぎます。")
	const parts = model.parts.map((part) => {
		const axis = (k) => part.uvs.filter((_, i) => i % 2 === k)
		const ends = (pick) => [0, 1].map((k) => axis(k).reduce((a, b) => pick(a, b)))
		return { ...part, min: ends(Math.min), max: ends(Math.max) }
	})
	const header = {
		bones: bones.map((bone) => ({ ...bone, position: bone.position.map((v) => Math.round(v * 1e6) / 1e6) })),
		min,
		max,
		meshes: meshes.map((mesh) => ({ points: mesh.points[1], lines: mesh.lines[1] })),
		parts: parts.map(({ name, mesh, points, min, max }) => ({ name, mesh, points: points.length, min, max })),
	}
	const text = Buffer.from(JSON.stringify(header))
	const size = Buffer.alloc(4)
	size.writeUInt32LE(text.length)
	const data = Buffer.concat([
		size,
		text,
		steps(
			Array.from(positions, (v, i) => to(min[i % 3], max[i % 3], v)),
			3,
		),
		bytesOf(Uint8Array.from(joints)),
		bytesOf(weights),
		steps([...lines], 2),
		...parts.flatMap(({ points, uvs, min, max }) => [
			steps([...points], 1),
			steps(
				Array.from(uvs, (v, i) => to(min[i % 2], max[i % 2], v)),
				2,
			),
		]),
	])
	writeFileSync(join(OUT, "model.bin"), gzipSync(data, { level: 9 }))
}

async function shrink() {
	const b = await browser()
	for (const [name, file] of Object.entries(IMAGES)) {
		const source = readFileSync(join(textureFolder, `${file}.png`)).toString("base64")
		const made = await b.run(`(async () => {
			const image = await createImageBitmap(await (await fetch("data:image/png;base64,${source}")).blob(), { resizeWidth: ${SIZE}, resizeHeight: ${SIZE}, resizeQuality: "high" })
			const canvas = document.createElement("canvas")
			canvas.width = canvas.height = ${SIZE}
			canvas.getContext("2d").drawImage(image, 0, 0)
			return canvas.toDataURL("image/webp", 0.82)
		})()`)
		writeFileSync(join(OUT, `${name}.webp`), Buffer.from(made.split(",")[1], "base64"))
	}
	await b.close()
}

mkdirSync(OUT, { recursive: true })
write(readModel())
await shrink()
