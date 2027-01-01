import { z } from "zod"
import { LabelName } from "../lib/library/inputs"
import type { Route } from "../utils/route"

const MAX_BODY = 128 * 1024 * 1024
const MAX_FRAMES = 18_001
const Recording = z
	.object({
		roles: z
			.array(z.string().regex(/^[a-zA-Z]{1,20}$/))
			.min(1)
			.max(40),
		limbs: z.record(z.string().regex(/^[a-zA-Z]{1,20}$/), z.tuple([z.number(), z.number(), z.number()])),
		length: z.number().positive().max(600),
		frames: z.int().min(2).max(MAX_FRAMES),
		data: z.base64(),
	})
	.refine(({ roles, frames, data }) => Buffer.byteLength(data, "base64") === frames * (3 + roles.length * 4) * 2)
const Motion = z.object({
	name: z
		.string()
		.transform((name) => name.trim().slice(0, 100))
		.pipe(LabelName),
	still: z.boolean(),
	recording: Recording,
})
const MotionId = z.string().regex(/^[0-9a-z]{1,16}$/)

export default (route: Route) => {
	route("get", "/motions/:id", (event) => useApp().lib.motions.recording(param(event)))
	route("post", "/motions", async (event) => {
		const { motions } = z
			.object({ motions: z.array(Motion).min(1).max(500) })
			.parse(await readJson(event, MAX_BODY))
		return { ids: useApp().lib.motions.add(motions) }
	})
	route("post", "/motions/layout", async (event) =>
		useApp().lib.motions.arrange(
			z
				.object({ order: z.array(MotionId).max(10_000), hide: MotionId, show: MotionId })
				.partial()
				.parse(await readJson(event)),
		),
	)
	route("patch", "/motions/:id", async (event) =>
		useApp().lib.motions.rename(param(event), z.object({ name: LabelName }).parse(await readJson(event)).name),
	)
	route("delete", "/motions/:id", (event) => useApp().lib.motions.delete(param(event)))
}
