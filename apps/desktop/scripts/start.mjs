import { Server } from "node:net"
import { fileURLToPath } from "node:url"

const port = Number(process.env.NITRO_PORT ?? 47610)
process.env.NITRO_PORT = String(port)
process.env.NITRO_HOST = "127.0.0.1"
process.env.AVATANCE_LICENSES ??= fileURLToPath(new URL("../.output/licenses.json", import.meta.url))

if (process.env.AVATANCE_PARENT) {
	process.stdin.resume()
	process.stdin.on("close", () => process.exit(0))
}

const { listen } = Server.prototype
Server.prototype.listen = function (...args) {
	Server.prototype.listen = listen
	this.prependOnceListener("error", (error) => {
		console.error(
			error.code === "EADDRINUSE" ? `ポート ${port} は使用中です。` : `起動に失敗しました（${error.code}）。`,
		)
		process.exit(error.code === "EADDRINUSE" ? 98 : 1)
	})
	if (process.env.AVATANCE_PARENT) this.once("listening", () => process.stdout.write("ready\n"))
	return listen.apply(this, args)
}
await import("../.output/server/index.mjs")
