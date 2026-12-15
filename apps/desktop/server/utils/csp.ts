import { createHash } from "node:crypto"

const INLINE = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g

export function contentPolicy(html: string): string {
	const hashes = [...html.matchAll(INLINE)].map(
		([, body]) => `'sha256-${createHash("sha256").update(body!).digest("base64")}'`,
	)
	return [
		"default-src 'self'",
		`script-src 'self' ${[...new Set(hashes)].join(" ")}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:",
		"font-src 'self' data:",
		"connect-src 'self' ipc: http://ipc.localhost",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	].join("; ")
}
