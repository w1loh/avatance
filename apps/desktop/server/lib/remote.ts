import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { UserError } from "./errors"
import { IMAGE_LIMIT } from "./webp"

const INDEX_LIMIT = 8 * 1024 * 1024
const JSON_LIMIT = 1024 * 1024
const MAX_REDIRECTS = 5

const PRIVATE = [
	/^127\./,
	/^10\./,
	/^192\.168\./,
	/^172\.(1[6-9]|2\d|3[01])\./,
	/^169\.254\./,
	/^0\./,
	/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
	/^(22[4-9]|2[3-5]\d)\./,
]

const isPrivate = (host: string): boolean => {
	const name = host.replace(/^\[|\]$/g, "").toLowerCase()
	if (name === "localhost" || name.endsWith(".localhost")) return true
	const kind = isIP(name)
	if (kind === 4) return PRIVATE.some((re) => re.test(name))
	if (kind === 6) {
		const dotted = name.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
		if (dotted) return isPrivate(dotted[1]!)
		const mapped = name.match(/^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/)
		if (mapped) {
			const [high, low] = [Number.parseInt(mapped[1]!, 16), Number.parseInt(mapped[2]!, 16)]
			return isPrivate([high >> 8, high & 255, low >> 8, low & 255].join("."))
		}
		return name === "::" || name === "::1" || /^f[cdf]/.test(name) || /^fe[89ab]/.test(name)
	}
	return false
}

async function checkHost(host: string, label: string): Promise<void> {
	const local = () => new UserError("ローカルネットワークの URL には接続できません。")
	if (isPrivate(host)) throw local()
	const name = host.replace(/^\[|\]$/g, "")
	if (isIP(name)) return
	const addresses = await lookup(name, { all: true, verbatim: true }).catch(() => {
		throw new UserError(`${label}への接続に失敗しました。`)
	})
	if (!addresses.length || addresses.some(({ address }) => isPrivate(address))) throw local()
}

async function request(start: string, label: string): Promise<Response> {
	const signal = AbortSignal.timeout(20_000)
	let url = start
	for (let n = 0; n <= MAX_REDIRECTS; n++) {
		const parsed = URL.parse(url)
		if (parsed?.protocol !== "https:") throw new UserError("https 以外の URL へ転送されました。")
		await checkHost(parsed.hostname, label)
		const response = await fetch(url, { signal, redirect: "manual", headers: { "user-agent": "Avatance" } }).catch(
			() => {
				throw new UserError(`${label}への接続に失敗しました。`)
			},
		)
		const next = [301, 302, 303, 307, 308].includes(response.status) && response.headers.get("location")
		if (!next) return response
		await response.body?.cancel()
		url = URL.parse(next, url)?.href ?? ""
	}
	throw new UserError(`${label}の転送回数が多すぎます。`)
}

async function fetchBytes(url: string, limit: number, label: string): Promise<Buffer> {
	const response = await request(url, label)
	if (response.status === 404) throw new UserError(`${label}が公開されていません（HTTP 404）。`, 404)
	if (!response.ok || !response.body) throw new UserError(`${label}の取得に失敗しました（HTTP ${response.status}）。`)
	const chunks: Uint8Array[] = []
	let size = 0
	for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
		size += chunk.length
		if (size > limit) throw new UserError(`${label}が大きすぎます。`)
		chunks.push(chunk)
	}
	return Buffer.concat(chunks)
}

export const fetchText = async (url: string): Promise<string> =>
	(await fetchBytes(url, INDEX_LIMIT, "配布インデックス")).toString("utf8")
export const fetchImage = (url: string): Promise<Buffer> => fetchBytes(url, IMAGE_LIMIT, "画像")
export const fetchJson = async (url: string, label: string): Promise<unknown> =>
	JSON.parse((await fetchBytes(url, JSON_LIMIT, label)).toString("utf8"))
