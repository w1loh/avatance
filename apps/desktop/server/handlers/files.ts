import { createReadStream } from "node:fs"
import type { Readable } from "node:stream"
import { z } from "zod"
import { OPENABLE } from "../../shared/types"
import { ZipReader } from "../lib/archive"
import { UserError } from "../lib/errors"
import { copyOut, decodeText, safeName } from "../lib/extract"
import { assetPackage, placeFile, unityEntries, unityFile } from "../lib/unity-assets"
import type { Route } from "../utils/route"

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
			if (view && size > 64 * 1024 * 1024) throw new UserError("ファイルが大きすぎます。")
			if (view) setHeader(event, "content-type", image!)
			else attachment(event, "application/octet-stream", name)
			setHeader(event, "content-length", size)
			return sendStream(event, stream)
		}
		const blob = lib.store.blobPath(file.hash)
		if (!path) return reply(file.size, createReadStream(blob))
		return ZipReader.use(blob, async (zip) => {
			const entry = zip.find(path)
			return await reply(entry.size, await zip.stream(entry))
		})
	})
	route("post", "/files/:hash/open", async (event) => {
		const { path, action } = z
			.object({ path: z.string(), action: z.enum(["open", "reveal", "expand"]) })
			.parse(await readJson(event))
		const { lib } = useApp()
		const file = lib.files.get(param(event, "hash"))
		if (action === "open" && !OPENABLE.test(path || file.name))
			throw new UserError("この形式のファイルは開けません。")
		const target = await copyOut(lib.store, file, path, action === "expand")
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
