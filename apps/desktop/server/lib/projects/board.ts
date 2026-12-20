import { createHash } from "node:crypto"
import { join } from "node:path"
import { UserError } from "../errors"
import { safeName } from "../extract"
import type { Library } from "../library"
import { packAssets } from "../unitypackage"
import { type BoardShader, material, prefab, textureMeta } from "./board-yaml"
import { readGuid } from "./files"

export const MAX_BOARD_BYTES = 8 * 1024 * 1024
const MAX_SIDE = 4096
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const WIDTH = 2

export function pngSize(png: Buffer): { width: number; height: number } {
	if (png.length > MAX_BOARD_BYTES) throw new UserError("画像が大きすぎます。", 413)
	if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE) || png.toString("latin1", 12, 16) !== "IHDR")
		throw new UserError("PNG の画像を送信してください。")
	const width = png.readUInt32BE(16)
	const height = png.readUInt32BE(20)
	if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) throw new UserError("画像の大きさが範囲外です。")
	return { width, height }
}

const guidOf = (projectId: string, file: string) =>
	createHash("md5").update(`avatance-credits/${projectId}/${file}`).digest("hex")

const UNLIT: BoardShader = { ref: "{fileID: 10752, guid: 0000000000000000f000000000000000, type: 0}", floats: [] }
const LILTOON = ["Packages/jp.lilxyzw.liltoon/Shader/lts.shader", "Assets/lilToon/Shader/lts.shader"]

export async function boardShader(root: string): Promise<BoardShader> {
	for (const path of LILTOON) {
		const guid = await readGuid(join(root, `${path}.meta`))
		if (guid) return { ref: `{fileID: 4800000, guid: ${guid}, type: 3}`, floats: [["_AsUnlit", 1]] }
	}
	return UNLIT
}

export async function packBoard(
	lib: Library,
	project: { id: string; name: string; path: string },
	png: Buffer,
): Promise<string> {
	const { width, height } = pngSize(png)
	const folder = `Assets/Avatance/Credits/${safeName(project.name)}`
	const [texture, mat, root] = ["Credits.png", "Credits.mat", "Credits.prefab"].map((file) =>
		guidOf(project.id, file),
	)
	const target = join(await lib.store.tempDir(), "Credits.unitypackage")
	await packAssets(
		[
			{ guid: texture!, pathname: `${folder}/Credits.png`, meta: textureMeta(texture!), source: png },
			{
				guid: mat!,
				pathname: `${folder}/Credits.mat`,
				meta: null,
				source: Buffer.from(material(await boardShader(project.path), texture!)),
			},
			{
				guid: root!,
				pathname: `${folder}/Credits.prefab`,
				meta: null,
				source: Buffer.from(prefab(mat!, WIDTH, Math.round((WIDTH * height * 1000) / width) / 1000)),
			},
		],
		target,
	)
	return target
}
