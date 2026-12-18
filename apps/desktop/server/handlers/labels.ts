import { z } from "zod"
import { LABEL_ICONS } from "../../shared/types"
import { transaction } from "../lib/db"
import { Id } from "../lib/ids"
import { AvatarName, LabelName } from "../lib/library/inputs"
import type { Route } from "../utils/route"

export default (route: Route) => {
	const Icon = z.enum(Object.keys(LABEL_ICONS) as [string, ...string[]]).optional()
	const FolderInput = z.object({ name: Name, parentId: Id.nullable().default(null), icon: Icon })
	route("post", "/folders", async (event) => ({
		id: useApp().lib.folders.save(FolderInput.parse(await readJson(event))),
	}))
	route("patch", "/folders/:id", async (event) => ({
		id: useApp().lib.folders.save({ id: param(event), ...FolderInput.parse(await readJson(event)) }),
	}))
	route("delete", "/folders/:id", (event) => useApp().lib.folders.delete(param(event)))
	const DefinitionInput = z.object({ name: LabelName })
	const AvatarScope = z.enum(["self", "wearable", "none"]).optional()
	for (const kind of ["categories", "tags"] as const) {
		route("post", `/${kind}`, async (event) => ({
			id: useApp().lib.labels.add(kind, DefinitionInput.parse(await readJson(event)).name),
		}))
		route("patch", `/${kind}/:id`, async (event) => {
			const body = await readJson(event)
			const input =
				kind === "categories"
					? DefinitionInput.extend({ avatarScope: AvatarScope }).parse(body)
					: DefinitionInput.extend({ icon: Icon }).parse(body)
			const { lib } = useApp()
			transaction(lib.db, () => {
				lib.labels.rename(kind, param(event), input.name, "icon" in input ? input.icon : undefined)
				if ("avatarScope" in input && input.avatarScope)
					lib.labels.setAvatarScope(param(event), input.avatarScope)
			})
		})
		route("delete", `/${kind}/:id`, (event) => useApp().lib.labels.delete(kind, param(event)))
	}
	const AvatarInput = DefinitionInput.extend({
		aliases: z.array(AvatarName).max(50).default([]),
	})
	route("post", "/avatars", async (event) => ({
		id: useApp().lib.avatars.save(null, AvatarInput.parse(await readJson(event))),
	}))
	route("patch", "/avatars/:id", async (event) => ({
		id: useApp().lib.avatars.save(param(event), AvatarInput.parse(await readJson(event))),
	}))
	route("delete", "/avatars/:id", (event) => useApp().lib.avatars.delete(param(event)))
	route("post", "/avatar-links", async (event) => {
		const input = z.object({ name: AvatarName, productId: Id.nullable() }).parse(await readJson(event))
		useApp().lib.avatars.link(input.name, input.productId)
	})
}
