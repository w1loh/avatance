import { homedir } from "node:os"
import { MIN_PROTOCOL, PROTOCOL } from "@avatance/shared"
import type { H3Event } from "h3"
import { ZodError } from "zod"
import { UserError } from "../lib/errors"

export function logError(error: unknown): void {
	const text = error instanceof Error ? (error.stack ?? error.message) : String(error)
	console.error(text.replaceAll(homedir(), "~").replaceAll(homedir().replaceAll("\\", "/"), "~"))
}

export function handle(run: (event: H3Event) => unknown) {
	const fail = (event: H3Event, status: number, message: string, detail: unknown = null) => {
		setResponseStatus(event, status)
		return { error: { message, detail } }
	}
	return defineEventHandler(async (event) => {
		try {
			const result = await run(event)
			return result === undefined && !event.handled ? { ok: true } : result
		} catch (error) {
			if (error instanceof UserError) return fail(event, error.status, error.message, error.detail ?? null)
			if (error instanceof ZodError) {
				const message = error.issues[0]?.message ?? ""
				return fail(event, 400, /[ぁ-ん]/.test(message) ? message : "入力の形式が不正です。")
			}
			logError(error)
			return fail(event, 500, "予期しないエラーが発生しました。")
		}
	})
}

export async function readBytes(event: H3Event, limit: number): Promise<Buffer> {
	const chunks: Buffer[] = []
	let size = 0
	for await (const chunk of event.node.req) {
		size += chunk.length
		if (size > limit) throw new UserError("送信された内容が大きすぎます。", 413)
		chunks.push(chunk)
	}
	return Buffer.concat(chunks)
}

export async function readJson(event: H3Event, limit = 12 * 1024 * 1024): Promise<unknown> {
	if (!getHeader(event, "content-type")?.startsWith("application/json"))
		throw new UserError("JSON を送信してください。", 415)
	const body = await readBytes(event, limit)
	try {
		return JSON.parse(body.toString("utf8"))
	} catch {
		throw new UserError("JSON の読み取りに失敗しました。")
	}
}

export const bearer = (event: H3Event): string => getHeader(event, "authorization")?.match(/^Bearer (.+)$/)?.[1] ?? ""

export function checkProtocol(event: H3Event): void {
	const version = Number(getHeader(event, "x-avatance-protocol"))
	if (!(version >= MIN_PROTOCOL)) throw new UserError("拡張が古いため、接続不可です。拡張を更新してください。", 426)
	if (version > PROTOCOL) throw new UserError("アプリが古いため、接続不可です。アプリを更新してください。", 426)
}
