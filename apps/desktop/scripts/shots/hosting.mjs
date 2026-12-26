import { readFile } from "node:fs/promises"
import { join } from "node:path"

const live = process.env.SHOTS_LIVE
const passthrough = globalThis.fetch
const HOSTS = ["example.github.io", "example.com"]

globalThis.fetch = async (input, init) => {
	const { hostname, pathname } = new URL(input instanceof Request ? input.url : String(input))
	if (!HOSTS.includes(hostname)) return passthrough(input, init)
	const body = await readFile(join(live, hostname, pathname)).catch(() => null)
	return new Response(body ?? "", { status: body ? 200 : 404 })
}
