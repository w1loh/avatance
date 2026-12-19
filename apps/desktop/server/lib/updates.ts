import { z } from "zod"
import { version } from "../../package.json"
import { isNewer, type ReleaseNote, type UpdateInfo } from "../../shared/types"
import { UserError } from "./errors"
import { fetchJson } from "./remote"

const RELEASES = "https://api.github.com/repos/w1loh/avatance/releases?per_page=20"
const PAGE = /^https:\/\/github\.com\/w1loh\/avatance\/releases\/tag\/v\d+\.\d+\.\d+$/
const VERSION = /^\d+\.\d+\.\d+$/
const KEEP_MS = 60 * 60 * 1000
const FORCE_KEEP_MS = 60 * 1000
const NOTES_MAX = 20_000

const Release = z.object({
	tag_name: z.string(),
	html_url: z.string(),
	body: z.string().nullish(),
	published_at: z.string().nullish(),
	draft: z.boolean().optional(),
	prerelease: z.boolean().optional(),
})
let cached: { at: number; info: UpdateInfo; url: string | null } | undefined

async function releases(): Promise<{ url: string; items: ReleaseNote[] }> {
	let body: unknown
	try {
		body = await fetchJson(RELEASES, "更新情報")
	} catch (error) {
		if ((error as UserError).status === 404) return { url: "", items: [] }
		throw error
	}
	const list = z.array(Release).safeParse(body)
	if (!list.success) throw new UserError("更新情報を読み取れません。")
	const published = list.data.filter((r) => !r.draft && !r.prerelease)
	const items = published.map((r) => ({
		version: r.tag_name.replace(/^v/, ""),
		date: r.published_at ?? null,
		notes: r.body?.replace(/\r\n?/g, "\n").trim().slice(0, NOTES_MAX) || null,
	}))
	if (items.some((r) => !VERSION.test(r.version)) || published.some((r) => !PAGE.test(r.html_url)))
		throw new UserError("更新情報を読み取れません。")
	return { url: published[0]?.html_url ?? "", items }
}

export async function checkUpdate(force = false): Promise<UpdateInfo> {
	if (cached && Date.now() - cached.at < (force ? FORCE_KEEP_MS : KEEP_MS)) return cached.info
	const { url, items } = await releases()
	const latest = items[0]?.version ?? null
	const info: UpdateInfo = { latest, newer: !!latest && isNewer(latest, version), releases: items }
	cached = { at: Date.now(), info, url: url || null }
	return info
}

export function releaseUrl(): string {
	if (!cached?.info.newer || !cached.url) throw new UserError("新しいバージョンはありません。")
	return cached.url
}
