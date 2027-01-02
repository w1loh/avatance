import { PackageId, Sha256 } from "@avatance/shared"
import type { H3Event } from "h3"
import { z } from "zod"
import { CREDIT_EXTRA_LIMITS } from "../../shared/types"
import { Id } from "../lib/ids"
import { BoardSchema, MAX_BOARD_BODY, packBoard } from "../lib/projects/board"
import { credits } from "../lib/projects/credits"
import type { Route } from "../utils/route"

const Picked = z.object({
	hash: Sha256,
	entry: z.string().max(4096),
	guids: z
		.array(z.string().regex(/^[0-9a-f]{32}$/))
		.min(1)
		.max(100_000)
		.optional(),
})
const CreditExtra = z.object({
	name: z.string().trim().max(CREDIT_EXTRA_LIMITS.text),
	by: z.string().trim().max(CREDIT_EXTRA_LIMITS.text),
	url: z.string().trim().max(CREDIT_EXTRA_LIMITS.url),
})
const Count = z.number().int().min(0)
const Load = z.object({
	triangles: Count,
	visible: Count,
	skinned: Count,
	basic: Count,
	slots: Count,
	bits: Count,
	missing: Count,
	dynamic: z.boolean(),
})
const Drawn = z.object({
	key: z.string().min(1).max(4096),
	saved: z.number().int(),
	image: z.string(),
	face: z.string().nullable(),
	load: Load.nullable(),
})
const OwnRelease = z.object({ releaseId: Id })
const IndexedRelease = z.object({ packageId: PackageId, version: z.string().min(1).max(100) })
const ReleaseRef = z.union([OwnRelease, IndexedRelease])
const InstallInput = z.union([Picked.extend(OwnRelease.shape), Picked.extend(IndexedRelease.shape)])

export default (route: Route) => {
	route("get", "/projects", async (event) => {
		const { projects } = useApp()
		if (getQuery(event).running) await projects.refreshRunning()
		return projects.list()
	})
	route("post", "/projects", async (event) => ({
		id: await useApp().projects.add(
			z.object({ path: z.string().trim().min(1).max(1000) }).parse(await readJson(event)).path,
		),
	}))
	route("get", "/projects/usage", () => useApp().projects.usage())
	route("get", "/projects/updates", () => useApp().projects.updates())
	route("post", "/projects/scan", async () => ({ count: await useApp().projects.startAll() }))
	route("post", "/projects/portrait", async (event) =>
		nextPortrait(z.object({ hurry: z.boolean() }).parse(await readJson(event)).hurry),
	)
	route("get", "/projects/:id", (event) => useApp().projects.detail(param(event)))
	route("delete", "/projects/:id", (event) => useApp().projects.remove(param(event)))
	route("patch", "/projects/:id", async (event) =>
		useApp().projects.mark(
			param(event),
			z
				.object({
					favorite: z.boolean().optional(),
					note: z.string().trim().max(200).optional(),
					extras: z.array(CreditExtra).max(CREDIT_EXTRA_LIMITS.count).optional(),
				})
				.parse(await readJson(event)),
		),
	)
	route("post", "/projects/:id/scan", async (event) => {
		const { projects } = useApp()
		const { id } = await projects.find(param(event))
		projects.start(id).catch(logError)
	})
	route("get", "/projects/:id/files", (event) =>
		useApp().projects.files(param(event), z.string().min(1).max(300).parse(getQuery(event).package)),
	)
	route("post", "/projects/:id/mistaken", async (event) => {
		const { package: packageId, on } = z
			.object({ package: z.string().min(1).max(300), on: z.boolean() })
			.parse(await readJson(event))
		useApp().projects.setMistaken(param(event), [packageId], on)
	})
	route("get", "/projects/:id/references", (event) =>
		useApp().projects.remover.references(param(event), z.string().min(1).max(300).parse(getQuery(event).package)),
	)
	route("post", "/projects/:id/remove", async (event) => {
		const { projects } = useApp()
		const { package: packageId } = z.object({ package: z.string().min(1).max(300) }).parse(await readJson(event))
		const result = await projects.remover.remove(param(event), packageId)
		projects.start(param(event)).catch(logError)
		return result
	})
	const pathQuery = (event: H3Event) => z.string().min(1).max(4096).parse(getQuery(event).path)
	route("get", "/projects/:id/avatars", (event) => useApp().projects.avatars.list(param(event)))
	route("post", "/projects/:id/avatars/picture", async (event) => {
		const { key, saved, ...portrait } = Drawn.parse(await readJson(event))
		await useApp().projects.avatars.setPicture(param(event), key, saved, portrait)
	})
	route("post", "/projects/:id/cover", async (event) => {
		const { image } = z.object({ image: z.string().nullable() }).parse(await readJson(event))
		await useApp().projects.setCover(param(event), image)
	})
	const Scene = z.object({ scene: z.string().min(1).max(4096) })
	route("get", "/projects/:id/worlds", (event) => useApp().projects.worlds.scenes(param(event)))
	route("post", "/projects/:id/worlds", async (event) => {
		await useApp().projects.worlds.choose(param(event), Scene.parse(await readJson(event)).scene)
	})
	route("get", "/projects/:id/worlds/look", (event) => useApp().projects.worlds.look(param(event), pathQuery(event)))
	route("get", "/projects/:id/worlds/model", async (event) =>
		sendModel(event, await useApp().projects.worlds.model(param(event), pathQuery(event))),
	)
	route("get", "/projects/:id/prefab", (event) => useApp().projects.avatars.look(param(event), pathQuery(event)))
	route("get", "/projects/:id/model", async (event) =>
		sendModel(event, await useApp().projects.avatars.model(param(event), pathQuery(event))),
	)
	route("get", "/projects/:id/credits", async (event) => {
		const { lib, projects } = useApp()
		const id = param(event)
		return credits(lib, await projects.detail(id), projects.used(id), projects.extras(id))
	})
	route("post", "/projects/:id/credits/unity", async (event) => {
		const { lib, projects } = useApp()
		const project = await projects.find(param(event))
		const board = BoardSchema.parse(await readJson(event, MAX_BOARD_BODY))
		openExternal(await packBoard(lib, project, board))
	})
	route("post", "/projects/:id/watch", (event) => useApp().projects.watch(param(event)))
	route("post", "/projects/:id/unity", (event) => useApp().projects.openUnity(param(event)))
	route("get", "/projects/:id/state", async (event) => ({ state: await useApp().projects.state(param(event)) }))
	route("post", "/projects/:id/check", async (event) => {
		const { items, sources } = z
			.object({
				items: z.array(ReleaseRef).min(1).max(200),
				sources: z.array(Picked.pick({ hash: true, entry: true })).max(200),
			})
			.parse(await readJson(event))
		return useApp().projects.check(param(event), items, sources)
	})
	route("post", "/projects/:id/plan", async (event) =>
		useApp().projects.installer.plan(
			param(event),
			z.object({ items: z.array(InstallInput).min(1).max(200) }).parse(await readJson(event)).items,
		),
	)
	route("post", "/projects/:id/install", async (event) => {
		const { projects } = useApp()
		const { planId, replace } = z
			.object({ planId: z.uuid(), replace: z.enum(["none", "old", "all"]) })
			.parse(await readJson(event))
		const result = await projects.installer.install(param(event), planId, replace)
		projects.start(param(event)).catch(logError)
		return result
	})
	route("post", "/projects/discard", () => useApp().projects.installer.discard())
	route("get", "/projects/:id/progress", (event) => useApp().projects.progress(param(event), progressAfter(event)))
}
