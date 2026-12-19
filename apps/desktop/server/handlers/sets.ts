import { z } from "zod"
import { Id } from "../lib/ids"
import type { Route } from "../utils/route"

const Item = z.object({
	productId: Id,
	releaseId: z.string().min(1).max(100).nullable().default(null),
	entries: z.array(z.string().max(4096)).max(200).default([]),
})
const Items = z.array(Item).min(1).max(500)

export default (route: Route) => {
	route("get", "/sets/:id", (event) => useApp().lib.sets.get(param(event)))
	route("post", "/sets", async (event) => {
		const { name, items } = z
			.object({ name: Name, items: z.array(Item).max(500).default([]) })
			.parse(await readJson(event))
		return { id: useApp().lib.sets.create(name, items) }
	})
	route("patch", "/sets/:id", async (event) =>
		useApp().lib.sets.update(
			param(event),
			z
				.object({ name: Name.optional(), note: z.string().trim().max(2000).optional() })
				.parse(await readJson(event)),
		),
	)
	route("delete", "/sets/:id", (event) => useApp().lib.sets.delete(param(event)))
	route("post", "/sets/:id/items", async (event) => ({
		added: useApp().lib.sets.add(param(event), z.object({ items: Items }).parse(await readJson(event)).items),
	}))
	route("patch", "/sets/:id/items/:product", async (event) =>
		useApp().lib.sets.pin(
			param(event),
			param(event, "product"),
			z.object({ releaseId: z.string().min(1).max(100).nullable() }).parse(await readJson(event)).releaseId,
		),
	)
	route("delete", "/sets/:id/items/:product", (event) =>
		useApp().lib.sets.remove(param(event), param(event, "product")),
	)
}
