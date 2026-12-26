import { createReadStream } from "node:fs"
import { rm, stat } from "node:fs/promises"
import type { Readable } from "node:stream"
import type { H3Event } from "h3"
import { z } from "zod"
import { OPENABLE } from "../../shared/types"
import { ZipReader } from "../lib/archive"
import { UserError } from "../lib/errors"
import { copyOut, decodeText, safeName } from "../lib/extract"
import {
	assetPackage,
	lookTexture,
	modelFile,
	modelLook,
	prefabLook,
	packagedFile,
	placeFile,
	unityEntries,
	unityFile,
} from "../lib/unity-assets"
import type { Route } from "../utils/route"

const MAX_VIEW = 64 * 1024 * 1024
const MAX_MODEL = 256 * 1024 * 1024
const TOO_LARGE = "ファイルが大きすぎます。"

export default (route: Route) => {
	route("post", "/files", async (event) => {
		const name = z.string().min(1).max(1000).parse(getQuery(event).name)
		return useApp().lib.files.importStream(event.node.req, name)
	})
	route("patch", "/files/:hash", async (event) =>
		useApp().lib.files.setIgnored(
			param(event, "hash"),
			z.object({ ignored: z.boolean() }).parse(await readJson(event)).ignored,
		),
	)
	route("delete", "/files/:hash", (event) => useApp().lib.files.delete(param(event, "hash")))
	route("post", "/files/:hash/share", (event) => useApp().lib.sharing.share(param(event, "hash")))

	route("get", "/files/:hash/raw", async (event) => {
		const { lib } = useApp()
		const file = lib.files.get(param(event, "hash"))
		const { path = "", view } = z
			.object({ path: z.string().optional(), view: z.string().optional() })
			.parse(getQuery(event))
		const name = safeName(path || file.name)
		const image = IMAGE_TYPES[name.slice(name.lastIndexOf(".") + 1).toLowerCase()]
		if (view && !image) throw new UserError("表示に対応していない形式です。")
		const reply = (size: number, stream: Readable) => {
			if (view && size > MAX_VIEW) throw new UserError(TOO_LARGE)
			if (!view) attachment(event, "application/octet-stream", name)
			return sendSized(event, stream, size, view ? image : undefined)
		}
		const blob = lib.store.blobPath(file.hash)
		if (!path) return reply(file.size, createReadStream(blob))
		return ZipReader.use(blob, async (zip) => {
			const entry = zip.find(path)
			return await reply(entry.size, await zip.stream(entry))
		})
	})
	const modelQuery = (event: H3Event) => {
		const { lib } = useApp()
		const { path = "", package: source } = z
			.object({ path: z.string().optional(), package: z.string().optional() })
			.parse(getQuery(event))
		return [lib, lib.files.get(param(event, "hash")), path, source] as const
	}
	route("get", "/files/:hash/model", async (event) => {
		const { dir, target } = await modelFile(...modelQuery(event))
		const clean = () => rm(dir, { recursive: true, force: true }).catch(() => {})
		try {
			const { size } = await stat(target)
			if (size > MAX_MODEL) throw new UserError(TOO_LARGE)
			const stream = createReadStream(target).on("close", () => void clean())
			event.node.res.once("close", () => stream.destroy())
			return sendSized(event, stream, size, "application/octet-stream")
		} catch (error) {
			await clean()
			throw error
		}
	})
	route("get", "/files/:hash/model/look", (event) => modelLook(...modelQuery(event)))
	route("get", "/files/:hash/prefab", (event) => prefabLook(...modelQuery(event)))
	route("get", "/model/looks/:look/:index", async (event) => {
		const file = lookTexture(
			z.uuid().parse(getRouterParam(event, "look")),
			z.coerce.number().int().min(0).max(63).parse(getRouterParam(event, "index")),
		)
		const { size } = await stat(file)
		return sendSized(event, createReadStream(file), size, IMAGE_TYPES[file.slice(file.lastIndexOf(".") + 1)])
	})
	route("post", "/files/:hash/open", async (event) => {
		const {
			path,
			action,
			package: source,
		} = z
			.object({ path: z.string(), package: z.string().optional(), action: z.enum(["open", "reveal", "expand"]) })
			.parse(await readJson(event))
		const { lib } = useApp()
		const file = lib.files.get(param(event, "hash"))
		if (action === "open" && !OPENABLE.test(path || file.name))
			throw new UserError("この形式のファイルは開けません。")
		if (action === "expand" && source !== undefined) throw new UserError("この形式のファイルは展開できません。")
		const target =
			source === undefined
				? await copyOut(lib.store, file, path, action === "expand")
				: await packagedFile(lib, file, path, source)
		if (action === "reveal") revealFile(target)
		else openExternal(target)
	})

	route("get", "/files/:hash/tree", async (event) => {
		const { lib } = useApp()
		const file = lib.files.get(param(event, "hash"))
		const source = z.string().optional().parse(getQuery(event).package)
		const blob = lib.store.blobPath(file.hash)
		const toEntries = (paths: string[]) => paths.map((path) => ({ path, size: null }))
		if (source !== undefined) return toEntries(await unityEntries(lib, file, source))
		if (file.inspection.type !== "zip") return []
		return ZipReader.use(blob, async (zip) => zip.contents.map(({ path, size }) => ({ path, size })))
	})
	route("get", "/files/:hash/doc", async (event) => {
		const { lib } = useApp()
		const file = lib.files.get(param(event, "hash"))
		const path = z.string().parse(getQuery(event).path)
		if (!file.inspection.docs.includes(path)) throw new UserError("ファイルが見つかりません。", 404)
		return {
			text: decodeText(
				await ZipReader.use(lib.store.blobPath(file.hash), (zip) => zip.read(zip.find(path), 1024 * 1024)),
			),
		}
	})

	route("get", "/unity", async () => ({ projects: await unityProjects() }))
	route("post", "/files/:hash/unity", async (event) => {
		const { lib } = useApp()
		const { path } = z.object({ path: z.string() }).parse(await readJson(event))
		openExternal(await unityFile(lib, lib.files.get(param(event, "hash")), path))
	})
	route("post", "/files/:hash/unity/asset", async (event) => {
		const { lib } = useApp()
		const { path, source } = z.object({ path: z.string(), source: z.string() }).parse(await readJson(event))
		openExternal(await assetPackage(lib, lib.files.get(param(event, "hash")), path, source))
	})
	const bundle = z
		.array(z.object({ hash: z.string(), path: z.string() }))
		.min(1)
		.max(200)
	route("post", "/unity/bundle/check", async (event) => ({
		duplicates: await useApp().bundler.duplicates(z.object({ items: bundle }).parse(await readJson(event)).items),
	}))
	route("post", "/unity/bundle", async (event) => {
		const { items, name } = z
			.object({ items: bundle.min(2), name: z.string().min(1).max(200) })
			.parse(await readJson(event))
		openExternal(await useApp().bundler.build(items, name))
	})
	route("post", "/files/:hash/unity/place", async (event) => {
		const { lib } = useApp()
		const file = lib.files.get(param(event, "hash"))
		const input = z
			.object({ path: z.string(), folder: z.string(), project: z.string().min(1), overwrite: z.boolean() })
			.parse(await readJson(event))
		if (!(await unityProjects())?.some((p) => p.path === input.project))
			throw new UserError("プロジェクトが Unity で開かれていません。", 409)
		return placeFile(lib, file, input)
	})
}
