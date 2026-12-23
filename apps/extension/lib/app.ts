import { APP_ORIGIN, PROTOCOL } from "@avatance/shared"
import { load } from "./storage"

export class AppError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message)
	}
}

export const LAUNCH_URL = "avatance://open"

export const isUnreachable = (error: unknown): boolean => error instanceof AppError && error.status === 0

const unreachable = (error: unknown) =>
	new AppError(
		(error as Error)?.name === "TimeoutError" ? "Avatance が応答していません。" : "Avatance が起動していません。",
		0,
	)

export async function callApp<T>(path: string, body: unknown, token?: string): Promise<T> {
	let response: Response
	let data: any
	try {
		response = await fetch(`${APP_ORIGIN}/ext/${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-avatance-protocol": String(PROTOCOL),
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(10_000),
		})
		data = await response.json().catch((error: Error) => {
			if (error.name === "TimeoutError") throw error
			return null
		})
	} catch (error) {
		throw unreachable(error)
	}
	if (!response.ok) {
		throw new AppError(
			response.status === 401
				? "Avatance との接続が必要です。"
				: (data?.error?.message ?? "Avatance でエラーが発生しました。"),
			response.status,
		)
	}
	return data as T
}

export const callPaired = async <T>(path: string, body: unknown): Promise<T> =>
	callApp<T>(path, body, await load("token"))
