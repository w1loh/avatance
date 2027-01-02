import type { ModelLook, PrefabLook } from "../../shared/types"
import type { Actor, BoundClip } from "../utils/clip"
import { matchLooks, type Look } from "../utils/looks"
import { buffersOf, readModelStats, type Model } from "../utils/mesh"
import { openUrl } from "../utils/open-url"
import { readPrefabScene, type PrefabScene } from "../utils/prefab"
import type { Rule } from "../utils/reaction"
import type { ModelStats } from "../utils/stats"
import { download, sendTextures, type TextureMessage } from "./transfer"

const TEXTURE = 1024

export interface ModelRequest {
	base: string
	path: string
	pack: string | null
	prefab: boolean
}

export type ModelMessage =
	| { type: "progress"; loaded: number; total: number }
	| { type: "parsing" }
	| { type: "model"; model: Model; stats: ModelStats; actors: Actor[]; clips: BoundClip[]; rules: Rule[] }
	| { type: "looks"; looks: [string, Look][] }
	| TextureMessage
	| { type: "end" }
	| { type: "error"; message: string }

const send = (message: ModelMessage, transfer: Transferable[] = []) => postMessage(message, transfer)

const sendModel = (
	model: Model,
	stats: ModelStats,
	{ actors, clips, rules }: Pick<PrefabScene, "actors" | "clips" | "rules"> = { actors: [], clips: [], rules: [] },
) => send({ type: "model", model, stats, actors, clips, rules }, buffersOf(model))

async function sendLooks(id: string, looks: [string, Look][]) {
	send({ type: "looks", looks })
	await sendTextures(
		id,
		looks.map(([, look]) => look),
		TEXTURE,
		send,
	)
}

type Address = (route: string, path: string) => string

async function showModel(address: Address, path: string) {
	const pending: Promise<ModelLook | null> = openUrl(address("model/look", path))
		.then((r) => r.json())
		.catch(() => null)
	const data = await download(address("model", path), (loaded, total) => send({ type: "progress", loaded, total }))
	send({ type: "parsing" })
	const { model, stats: meshes } = readModelStats(data)
	const names = [...new Set(model.parts.map((p) => p.name))]
	sendModel(model, { meshes, synced: [], dynamic: false, missing: 0 })
	const look = await pending
	if (names.length && look?.id) await sendLooks(look.id, [...matchLooks(names, look.materials)])
}

async function showPrefab(address: Address, path: string) {
	const look: PrefabLook = await (await openUrl(address("prefab", path))).json()
	const files: Uint8Array[] = []
	const count = look.models.length
	for (const [i, model] of look.models.entries())
		files.push(
			await download(address("model", model.path), (loaded, total) =>
				send({ type: "progress", loaded: i + (total ? loaded / total : 0), total: count }),
			),
		)
	send({ type: "parsing" })
	const scene = readPrefabScene(look, files)
	const { model, looks, stats: meshes, unread } = scene
	const { synced, dynamic, missing } = look
	sendModel(model, { meshes, synced, dynamic, missing: missing + unread }, scene)
	if (looks.length) await sendLooks(look.id, looks)
}

self.onmessage = async ({ data: { base, path: root, pack, prefab } }: MessageEvent<ModelRequest>) => {
	const address: Address = (route, path) =>
		`${base}/${route}?${new URLSearchParams({ path, ...(pack === null ? {} : { package: pack }) })}`
	try {
		await (prefab ? showPrefab : showModel)(address, root)
		send({ type: "end" })
	} catch (error) {
		send({ type: "error", message: error instanceof Error ? error.message : "モデルを読み込めませんでした。" })
	}
}
