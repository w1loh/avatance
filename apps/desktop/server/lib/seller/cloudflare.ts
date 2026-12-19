import { createHash, randomBytes } from "node:crypto"
import { extname } from "node:path"
import { UserError } from "../errors"
import type { Files } from "../site"

export type Fetch = typeof fetch

const API = "https://api.cloudflare.com/client/v4"
const OAUTH = "https://dash.cloudflare.com/oauth2"
const CLIENT_ID = "d9080ad413e3dad7e290e7e2b2980e69"
export const clientId = (): string => process.env.AVATANCE_CLOUDFLARE_CLIENT_ID ?? CLIENT_ID
const SCOPES = ["account-settings.read", "workers-scripts.admin", "offline_access"]
const COMPATIBILITY_DATE = "2026-12-01"
const TYPES: Record<string, string> = {
	".json": "application/json",
	".html": "text/html; charset=utf-8",
	".webp": "image/webp",
}
export const NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export interface Tokens {
	access: string
	refresh: string | null
	expiresAt: number
}

const base64url = (data: Buffer) => data.toString("base64url")
export const redirectOf = (port: number) => `http://127.0.0.1:${port}/oauth/cloudflare`

export function authorization(port: number): { url: string; state: string; verifier: string } {
	if (!clientId()) throw new UserError("このバージョンでは Cloudflare との連携を使用できません。", 409)
	const state = base64url(randomBytes(32))
	const verifier = base64url(randomBytes(48))
	const url = new URL(`${OAUTH}/auth`)
	url.search = new URLSearchParams({
		response_type: "code",
		client_id: clientId(),
		redirect_uri: redirectOf(port),
		scope: SCOPES.join(" "),
		state,
		code_challenge: base64url(createHash("sha256").update(verifier).digest()),
		code_challenge_method: "S256",
	}).toString()
	return { url: url.href, state, verifier }
}

const failed = () => new UserError("Cloudflare への接続に失敗しました。時間をおいて再度実行してください。", 502)
const expired = () => new UserError("Cloudflare との連携が切れています。連携し直してください。", 401)

export async function requestTokens(request: Fetch, form: Record<string, string>): Promise<Tokens> {
	const response = await request(`${OAUTH}/token`, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Avatance" },
		body: new URLSearchParams({ client_id: clientId(), ...form }),
		signal: AbortSignal.timeout(30_000),
	}).catch(() => {
		throw failed()
	})
	const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
	if ([400, 401].includes(response.status)) throw expired()
	if (!response.ok || typeof data?.access_token !== "string") throw failed()
	return {
		access: data.access_token,
		refresh: typeof data.refresh_token === "string" ? data.refresh_token : null,
		expiresAt: Date.now() + (typeof data.expires_in === "number" ? data.expires_in : 3600) * 1000,
	}
}

export async function revoke(request: Fetch, token: string): Promise<void> {
	await request(`${OAUTH}/revoke`, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Avatance" },
		body: new URLSearchParams({ client_id: clientId(), token }),
		signal: AbortSignal.timeout(30_000),
	}).catch(() => null)
}

export async function call<T>(request: Fetch, token: string, method: string, path: string, body?: unknown): Promise<T> {
	const headers: Record<string, string> = { authorization: `Bearer ${token}`, "user-agent": "Avatance" }
	if (body !== undefined && !(body instanceof FormData)) headers["content-type"] = "application/json"
	const response = await request(`${API}${path}`, {
		method,
		headers,
		body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
		signal: AbortSignal.timeout(120_000),
	}).catch(() => {
		throw failed()
	})
	const data = (await response.json().catch(() => null)) as {
		success?: boolean
		result?: T
		errors?: { message?: string }[]
	} | null
	if (response.status === 401) throw expired()
	const reason = data?.errors?.[0]?.message
	if (response.status === 403)
		throw new UserError(
			`Cloudflare で操作が許可されていません。連携時の権限を確認してください。${reason ? `（${reason}）` : ""}`,
			403,
		)
	if (!response.ok || !data?.success) {
		throw new UserError(
			`Cloudflare の操作に失敗しました（HTTP ${response.status}${reason ? `、${reason}` : ""}）。`,
			response.status === 404 ? 404 : 502,
		)
	}
	return data.result as T
}

const typeOf = (path: string) => TYPES[extname(path)] ?? "application/octet-stream"
const hashOf = (data: Buffer, path: string) =>
	createHash("sha256")
		.update(data.toString("base64") + extname(path).slice(1))
		.digest("hex")
		.slice(0, 32)

export async function deploy(
	request: Fetch,
	token: string,
	account: string,
	worker: string,
	files: Files,
): Promise<void> {
	const script = `/accounts/${account}/workers/scripts/${worker}`
	const entries = Object.entries(files).map(([path, body]) => {
		const data = Buffer.from(body)
		return { path, data, hash: hashOf(data, path) }
	})
	const session = await call<{ jwt: string; buckets?: string[][] }>(
		request,
		token,
		"POST",
		`${script}/assets-upload-session`,
		{ manifest: Object.fromEntries(entries.map((e) => [`/${e.path}`, { hash: e.hash, size: e.data.length }])) },
	)
	let completion = session.jwt
	const byHash = new Map(entries.map((e) => [e.hash, e]))
	for (const bucket of session.buckets ?? []) {
		const form = new FormData()
		for (const hash of bucket) {
			const entry = byHash.get(hash)
			if (!entry) throw failed()
			form.append(hash, new File([entry.data.toString("base64")], hash, { type: typeOf(entry.path) }))
		}
		const result = await call<{ jwt?: string }>(
			request,
			session.jwt,
			"POST",
			`/accounts/${account}/workers/assets/upload?base64=true`,
			form,
		)
		if (result?.jwt) completion = result.jwt
	}
	const form = new FormData()
	form.append(
		"metadata",
		new Blob(
			[
				JSON.stringify({
					compatibility_date: COMPATIBILITY_DATE,
					assets: {
						jwt: completion,
						config: { html_handling: "auto-trailing-slash", not_found_handling: "none" },
					},
				}),
			],
			{ type: "application/json" },
		),
	)
	await call(request, token, "PUT", script, form)
	await call(request, token, "POST", `${script}/subdomain`, { enabled: true, previews_enabled: false })
}
