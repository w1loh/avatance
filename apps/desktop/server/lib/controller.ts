import { CLIP, type ControllerMotions } from "../../shared/types"
import { scalar } from "../../shared/unity-clip"
import { blocks, REFERENCE, reference, toId, type Reference } from "../../shared/unity-yaml"
import { UserError } from "./errors"
import { readPathnames, readText, type Parts } from "./unitypackage"

const CONTROLLER_SIZE = 32 * 1024 * 1024
const CLIP_SIZE = 32 * 1024 * 1024
const CLIP_TOTAL = 512 * 1024 * 1024
const STATE = "1102"
const TREE = "206"
const BODY = /^ {4}attribute: (?:Root[TQ]\.|(?:Spine|Chest|UpperChest|Neck|Head|Left|Right) )/m
const CHILD = new RegExp(`^ *(?:- )?m_Motion: ${REFERENCE}`, "gm")

interface Use {
	state: string
	guid: string
}

export function clipsOf(text: string): Use[] {
	const all = blocks(text)
	const trees = new Map(all.filter(({ type }) => type === TREE).map(({ id, body }) => [id, body]))
	const follow = (state: string, first: Reference): Use[] => {
		const uses: Use[] = []
		const seen = new Set<bigint>()
		const next = [first]
		for (let at = next.pop(); at; at = next.pop()) {
			if (at.guid) uses.push({ state, guid: at.guid })
			else if (!seen.has(at.id)) {
				seen.add(at.id)
				const children = [...(trees.get(at.id)?.matchAll(CHILD) ?? [])]
				for (const [, id, guid] of children.reverse()) next.push({ id: toId(id!), guid })
			}
		}
		return uses
	}
	return all
		.filter(({ type }) => type === STATE)
		.flatMap(({ body }) => {
			const motion = reference(body, "m_Motion")
			return motion ? follow(scalar(body.match(/^ {2}m_Name: (.*)$/m)?.[1] ?? ""), motion) : []
		})
}

async function readController(each: Parts, root: string): Promise<string> {
	let text = ""
	await each(async (guid, part, body, size) => {
		if (guid !== root || part !== "asset") return
		if (size > CONTROLLER_SIZE) throw new UserError("ファイルが大きすぎます。")
		text = await readText(body, CONTROLLER_SIZE)
	})
	return text
}

async function bodyClips(each: Parts, wanted: Set<string>): Promise<Set<string>> {
	const found = new Set<string>()
	let left = CLIP_TOTAL
	await each(async (guid, part, body, size) => {
		if (part !== "asset" || !wanted.has(guid) || size > CLIP_SIZE || size > left) return
		left -= size
		if (BODY.test(await readText(body, CLIP_SIZE))) found.add(guid)
	})
	return found
}

export async function readControllerMotions(each: Parts, path: string): Promise<ControllerMotions> {
	const pathnames = await readPathnames(each)
	const root = [...pathnames].find(([, name]) => name === path)?.[0]
	if (!root) throw new UserError("unitypackage の中に見つかりません。", 404)
	const uses = [
		...new Map(clipsOf(await readController(each, root)).map((use) => [`${use.guid} ${use.state}`, use])).values(),
	]
	const inside = uses.filter(({ guid }) => CLIP.test(pathnames.get(guid) ?? ""))
	const wanted = new Set(inside.map(({ guid }) => guid))
	const bodies = await bodyClips(each, wanted)
	return {
		clips: inside
			.filter(({ guid }) => bodies.has(guid))
			.map(({ state, guid }) => ({ state, path: pathnames.get(guid)! })),
		others: wanted.size - bodies.size,
		missing: new Set(uses.map(({ guid }) => guid)).size - wanted.size,
	}
}
