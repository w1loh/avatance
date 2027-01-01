import { createReadStream } from "node:fs"
import { stat } from "node:fs/promises"
import type { Readable } from "node:stream"
import { BoothId, Sha256 } from "@avatance/shared"
import type { H3Event } from "h3"
import { z } from "zod"
import { UserError } from "../lib/errors"
import { Id } from "../lib/ids"

export type Route = (
	method: "get" | "post" | "patch" | "delete",
	path: string,
	run: (event: H3Event) => unknown,
) => void

export const Name = z.string().trim().min(1, "名前を入力してください。").max(200)
export const param = (event: H3Event, name = "id"): string =>
	(name === "hash" ? Sha256 : name === "itemId" ? BoothId : Id).parse(getRouterParam(event, name))
export const progressAfter = (event: H3Event): number =>
	z.coerce.number().int().min(0).default(0).parse(getQuery(event).after)
export const attachment = (event: H3Event, type: string, name: string): void =>
	setHeaders(event, {
		"content-type": type,
		"content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
	})
export const cacheForever = (event: H3Event, type: string): void =>
	setHeaders(event, { "content-type": type, "cache-control": "private, max-age=31536000, immutable" })
export const sendSized = (event: H3Event, stream: Readable, size: number, type?: string) => {
	if (type) setHeader(event, "content-type", type)
	setHeader(event, "content-length", size)
	return sendStream(event, stream)
}

const MAX_MODEL = 256 * 1024 * 1024

export async function sendModel(event: H3Event, path: string, closed = () => {}) {
	const { size } = await stat(path)
	if (size > MAX_MODEL) throw new UserError("ファイルが大きすぎます。")
	const stream = createReadStream(path).on("close", closed)
	event.node.res.once("close", () => stream.destroy())
	return sendSized(event, stream, size, "application/octet-stream")
}
