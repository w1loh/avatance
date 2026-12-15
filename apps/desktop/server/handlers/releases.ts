import { z } from "zod"
import { AvatarName, DraftInput } from "../lib/library/inputs"
import { NO_PROGRESS } from "../lib/progress"
import type { Route } from "../utils/route"

export default (route: Route) => {
	route("patch", "/packages/:id", async (event) =>
		useApp().lib.packages.patch(
			param(event),
			z
				.object({
					name: Name,
					published: z.boolean(),
					avatars: z.array(AvatarName).max(200),
				})
				.partial()
				.parse(await readJson(event)),
		),
	)
	route("get", "/releases/:id", (event) => {
		const release = useApp().lib.releases.get(param(event))
		const pkg = useApp().lib.packages.get(release.packageId)
		return { release, pkg, product: useApp().lib.products.get(pkg.productId) }
	})
	route("post", "/releases", async (event) => {
		const { lib } = useApp()
		const id = lib.releases.saveDraft(DraftInput.parse(await readJson(event)))
		return { id, productId: lib.packages.get(lib.releases.get(id).packageId).productId }
	})
	route("post", "/releases/:id/finalize", async (event) => {
		const { lib } = useApp()
		const id = param(event)
		const { allowUnbuilt } = z.object({ allowUnbuilt: z.boolean().default(false) }).parse(await readJson(event))
		const { warnings } = await lib.releases.finalize(id, allowUnbuilt)
		return { warnings, shared: lib.sharing.candidates(id) }
	})
	route(
		"get",
		"/releases/:id/progress",
		(event) => useApp().lib.releases.progress.get(param(event))?.read(progressAfter(event)) ?? NO_PROGRESS,
	)
	route("post", "/releases/:id/recheck", (event) => useApp().lib.builder.recheck(param(event)))
	route("post", "/releases/:id/revise", (event) => ({ id: useApp().lib.releases.revise(param(event)) }))
	route("post", "/releases/:id/restore", (event) => useApp().lib.releases.restore(param(event)))
	route("delete", "/releases/:id", (event) => useApp().lib.releases.delete(param(event)))
}
