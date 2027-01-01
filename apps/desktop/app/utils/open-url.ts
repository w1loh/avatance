import { ApiError } from "./api"

export async function openUrl(url: string): Promise<Response> {
	const response = await fetch(url)
	if (response.ok) return response
	const body = await response.json().catch(() => null)
	throw new ApiError(body?.error?.message ?? "読み込みに失敗しました。", response.status)
}
