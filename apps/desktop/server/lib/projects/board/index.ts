import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { join } from "node:path"
import { type Board, type BoardFontName, bodySlab, ROUND } from "../../../../shared/board"
import { UserError } from "../../errors"
import { safeName } from "../../extract"
import type { Library } from "../../library"
import { mergePackages, packAssets, type PackEntry } from "../../unitypackage"
import { readGuid } from "../files"
import { essentials } from "./essentials"
import { FONT_ID, fontAsset } from "./font"
import { MESH_ID, meshAsset } from "./mesh"
import { OFL } from "./ofl"
import { boardPrefab } from "./prefab"
import { pngSize, textureMeta } from "./texture"
import { assetMeta, bodyMaterial, MATERIAL_ID } from "./yaml"

export { BoardSchema, MAX_BOARD_BODY } from "./schema"

const WORLDS_SDK = "Packages/com.vrchat.worlds/Runtime/VRCSDK/Plugins/VRCSDK3.dll.meta"
const FONT_NAMES: Record<BoardFontName, string> = { regular: "Regular", bold: "SemiBold" }

const guidOf = (projectId: string, file: string) =>
	createHash("md5").update(`avatance-credits/${projectId}/${file}`).digest("hex")

export function boardEntries(projectId: string, folder: string, board: Board, shape: boolean): PackEntry[] {
	const entry = (file: string, source: string | Buffer, meta?: (guid: string) => string): PackEntry => {
		const guid = guidOf(projectId, file)
		return { guid, pathname: `${folder}/${file}`, meta: meta?.(guid) ?? null, source: Buffer.from(source) }
	}
	const fontEntries = (key: BoardFontName) => {
		const name = FONT_NAMES[key]
		const png = Buffer.from(board.fonts[key].png, "base64")
		const { width, height } = pngSize(png)
		if (width !== height) throw new UserError("フォントの画像の大きさが不正です。")
		const atlas = entry(`Fonts/${name} Atlas.png`, png, (guid) =>
			textureMeta(guid, { type: "alpha", mipmaps: false }),
		)
		const font = entry(`Fonts/${name}.asset`, fontAsset(name, board.fonts[key], atlas.guid, width), (guid) =>
			assetMeta(guid, FONT_ID),
		)
		return { atlas, font }
	}
	const regular = fontEntries("regular")
	const bold = fontEntries("bold")
	const [mark, round] = [
		{ file: "Mark.png", data: board.mark, border: 0 },
		{ file: "Round.png", data: board.round, border: ROUND.radius },
	].map(({ file, data, border }) => {
		const png = Buffer.from(data, "base64")
		pngSize(png)
		return entry(file, png, (guid) => textureMeta(guid, { type: "sprite", mipmaps: true, border }))
	}) as [PackEntry, PackEntry]
	const mesh = entry("Board.asset", meshAsset("Board", bodySlab(board.layout, 1)), (guid) => assetMeta(guid, MESH_ID))
	const body = entry("Board.mat", bodyMaterial(board.layout), (guid) => assetMeta(guid, MATERIAL_ID))
	const prefab = boardPrefab(board.layout, {
		fonts: { regular: regular.font.guid, bold: bold.font.guid },
		mark: mark.guid,
		round: round.guid,
		mesh: mesh.guid,
		body: body.guid,
		shape,
	})
	return [
		regular.atlas,
		regular.font,
		bold.atlas,
		bold.font,
		entry("Fonts/OFL.txt", OFL),
		mark,
		round,
		mesh,
		body,
		entry("CreditBoard.prefab", prefab),
	]
}

export async function packBoard(
	lib: Library,
	project: { id: string; name: string; path: string },
	board: Board,
): Promise<string> {
	const shape = !!(await readGuid(join(project.path, WORLDS_SDK)))
	const entries = boardEntries(project.id, `Assets/Avatance/Credits/${safeName(project.name)}`, board, shape)
	const resources = await essentials(project.path)
	const dir = await lib.store.tempDir()
	const target = join(dir, "Credits.unitypackage")
	if (!resources.length) await packAssets(entries, target)
	else {
		const own = join(dir, "Board.unitypackage")
		await packAssets(entries, own)
		await mergePackages([...resources, (use) => use(createReadStream(own))], target)
	}
	return target
}
