import { z } from "zod"
import { version } from "../../package.json"
import type { UpdateInfo } from "../../shared/types"
import { UserError } from "./errors"
import { fetchJson } from "./remote"

const LATEST = "https://api.github.com/repos/w1loh/avatance/releases/latest"
const PAGE = /^https:\/\/github\.com\/w1loh\/avatance\/releases\/tag\/v\d+\.\d+\.\d+$/
const VERSION = /^\d+\.\d+\.\d+$/
const KEEP_MS = 60 * 60 * 1000
const FORCE_KEEP_MS = 60 * 1000
const NOTES_MAX = 20_000

const Release = z.object({ tag_name: z.string(), html_url: z.string(), body: z.string().nullish() })
let cached: { at: number; info: UpdateInfo; url: string | null } | undefined

export function isNewer(latest: string, current: string): boolean {
	const [a, b] = [latest, current].map((v) => v.split(".").map(Number))
	for (let i = 0; i < 3; i++) if (a![i] !== b![i]) return a![i]! > b![i]!
	return false
}

async function latestRelease(): Promise<{ latest: string; url: string; notes: string | null } | null> {
	let body: unknown
	try {
		body = await fetchJson(LATEST, "更新情報")
	} catch (error) {
		if ((error as UserError).status === 404) return null
		throw error
	}
	const release = Release.safeParse(body)
	const latest = release.data?.tag_name.replace(/^v/, "") ?? ""
	if (!release.success || !VERSION.test(latest) || !PAGE.test(release.data.html_url))
		throw new UserError("更新情報を読み取れません。")
	const notes = release.data.body?.replace(/\r\n?/g, "\n").trim().slice(0, NOTES_MAX) || null
	return { latest, url: release.data.html_url, notes }
}

export async function checkUpdate(force = false): Promise<UpdateInfo> {
	if (cached && Date.now() - cached.at < (force ? FORCE_KEEP_MS : KEEP_MS)) return cached.info
	const release = await latestRelease()
	const info: UpdateInfo = {
		latest: release?.latest ?? null,
		newer: !!release && isNewer(release.latest, version),
		notes: release?.notes ?? null,
	}
	cached = { at: Date.now(), info, url: release?.url ?? null }
	return info
}

export function releaseUrl(): string {
	if (!cached?.info.newer || !cached.url) throw new UserError("新しいバージョンはありません。")
	return cached.url
}
