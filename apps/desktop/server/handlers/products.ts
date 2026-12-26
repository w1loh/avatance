import { createReadStream } from "node:fs"
import { z } from "zod"
import { CHECK_LIMIT, IMAGE_TYPES } from "../../shared/types"
import { UserError } from "../lib/errors"
import { Id } from "../lib/ids"
import { AvatarName, ProductPatch, TagName } from "../lib/library/inputs"
import { replaceSource, sourceOf, sourcesOf } from "../lib/migration"
import type { Route } from "../utils/route"

export default (route: Route) => {
	const tell = async (id: string) => {
		const { lib, indexes, projects } = useApp()
		return {
			product: lib.products.get(id),
			packages: lib.packages.list(id),
			index: indexes.forProduct(id),
			source: sourceOf(lib, id),
			projects: await projects.uses(id),
		}
	}
	route("post", "/products", async (event) => ({
		id: useApp().lib.products.create(
			ProductPatch.pick({ name: true, shop: true, url: true })
				.required({ name: true })
				.parse(await readJson(event)),
		),
	}))
	route("get", "/products/:id/sources", (event) => sourcesOf(useApp().lib, param(event)))
	route("post", "/products/:id/source", async (event) =>
		replaceSource(
			useApp().lib,
			param(event),
			z.object({ sourceId: Id.nullable() }).parse(await readJson(event)).sourceId,
		),
	)
	route("get", "/products/:id", (event) => tell(param(event)))
	route("patch", "/products/:id", async (event) =>
		useApp().lib.products.patch(param(event), ProductPatch.parse(await readJson(event))),
	)
	route("post", "/products/:id/thumbnail", async (event) =>
		useApp().lib.thumbnails.set(
			param(event),
			z.object({ image: z.string().nullable() }).parse(await readJson(event)).image,
			true,
		),
	)
	route("post", "/products/check", async (event) => {
		const { lib } = useApp()
		const { ids, open } = z
			.object({ ids: z.array(Id).min(1).max(5000), open: z.boolean() })
			.parse(await readJson(event))
		if (open && ids.length > CHECK_LIMIT)
			throw new UserError(`同時に表示可能な商品ページは${CHECK_LIMIT}件までです。`)
		const products = ids.map((id) => lib.products.get(id))
		if (open && products.some((p) => !p.url)) throw new UserError("URL が登録されていません。")
		for (const product of products) {
			if (open) openPage(product.url)
			lib.products.markChecked(product.id)
		}
		lib.touch("library")
	})
	route("post", "/products/:id/open", (event) => {
		const { url } = useApp().lib.products.get(param(event))
		if (!url) throw new UserError("URL が登録されていません。")
		openPage(url)
	})
	route("post", "/booth/:itemId/ignore", (event) => useApp().lib.booth.ignore(param(event, "itemId")))
	route("delete", "/booth/:itemId/ignore", (event) => useApp().lib.booth.include(param(event, "itemId")))
	route("delete", "/products/:id", (event) => useApp().lib.products.purge(param(event)))
	route("post", "/products/bulk", async (event) => {
		const { ids, trash, addTags, removeTags, addAvatars, ...patch } = z
			.object({
				ids: z.array(Id).min(1).max(5000),
				trash: z.boolean().optional(),
				folderId: Id.nullable().optional(),
				published: z.boolean().optional(),
				hidden: z.boolean().optional(),
				adult: z.boolean().optional(),
				categoryId: Id.nullable().optional(),
				addTags: z.array(TagName).max(100).default([]),
				removeTags: z.array(TagName).max(100).default([]),
				addAvatars: z.array(AvatarName).max(100).default([]),
			})
			.parse(await readJson(event))
		useApp().lib.products.bulk(ids, { patch, addTags, removeTags, addAvatars, trash })
	})
	route("get", "/thumbnails/:name", (event) => {
		const match = getRouterParam(event, "name")!.match(/^[0-9a-f]{16}\.(png|jpg|webp)$/)
		if (!match) throw new UserError("画像が見つかりません。", 404)
		cacheForever(event, IMAGE_TYPES[match[1]!]!)
		return sendStream(event, createReadStream(useApp().lib.thumbnails.path(match[0])))
	})
}
