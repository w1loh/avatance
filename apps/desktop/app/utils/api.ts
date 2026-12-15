export class ApiError extends Error {
	constructor(
		message: string,
		readonly status = 0,
		readonly detail: any = null,
	) {
		super(message)
	}
}

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
	let response: Response
	try {
		response = await fetch(`/api${path}`, {
			method,
			...(body === undefined
				? {}
				: body instanceof Blob
					? { body }
					: { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
		})
	} catch {
		throw new ApiError("アプリのサーバーへの接続に失敗しました。")
	}
	if (response.ok && response.headers.get("content-type") === "application/zip") return (await response.blob()) as T
	const data = await response.json().catch(() => null)
	if (!response.ok)
		throw new ApiError(
			data?.error?.message ?? "予期しないエラーが発生しました。",
			response.status,
			data?.error?.detail,
		)
	return data
}

export interface FinalizeResult {
	warnings: string[]
	shared: { hash: string; name: string; packages: string[] }[]
}
export const isUnbuildable = (error: unknown): boolean => error instanceof ApiError && !!error.detail?.unbuildable
