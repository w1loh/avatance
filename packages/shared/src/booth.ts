import { z } from "zod"

export const LIBRARY_URL = "https://accounts.booth.pm/library"
export const IMAGE_ORIGIN = "https://booth.pximg.net"

export const LIMITS = {
	name: 300,
	shop: 200,
	category: 100,
	tag: 100,
	tags: 200,
	option: 300,
	options: 100,
	files: 200,
	products: 100,
} as const

export const BoothId = z.string().regex(/^\d{1,20}$/)

export const clip = (value: unknown, max: number = Infinity): string =>
	typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""

export function isBoothImage(value: unknown): value is string {
	const url = typeof value === "string" ? URL.parse(value) : null
	return url?.origin === IMAGE_ORIGIN && !url.username && !url.password
}

function parse(value: string): URL | null {
	try {
		const url = new URL(value)
		const ok =
			url.protocol === "https:" &&
			!url.port &&
			!url.username &&
			!url.password &&
			(url.hostname === "booth.pm" || url.hostname.endsWith(".booth.pm"))
		return ok ? url : null
	} catch {
		return null
	}
}

export const downloadUrl = (fileId: string): string => `https://booth.pm/downloadables/${fileId}`
export const itemUrl = (itemId: string): string => `https://booth.pm/ja/items/${itemId}`

export function parseDownloadUrl(value: string): string | null {
	const url = parse(value)
	if (url?.hostname !== "booth.pm") return null
	return url.pathname.match(/^\/downloadables\/(\d+)\/?$/)?.[1] ?? null
}

export function parseFileUrl(value: string, fileId: string): string | null {
	const match = URL.parse(value)?.pathname.match(/\/f\/(\d{1,20})\/(\d{1,20})\//)
	return match?.[2] === fileId ? match[1]! : null
}

export function parseItemUrl(value: string): string | null {
	return parse(value)?.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?items\/(\d+)\/?$/)?.[1] ?? null
}

export function parseManageUrl(value: string): { itemId: string; fileId: string } | null {
	const url = parse(value)
	if (url?.hostname !== "manage.booth.pm") return null
	const match = url.pathname.match(/^\/items\/(\d+)\/downloadables\/(\d+)\/?$/)
	return match ? { itemId: match[1]!, fileId: match[2]! } : null
}
