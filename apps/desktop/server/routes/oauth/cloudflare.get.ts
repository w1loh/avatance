import { UserError } from "../../lib/errors"

const page = (title: string, body: string) =>
	`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>${title}</title><body style="font-family:sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.7"><h1 style="font-size:1.25rem">${title}</h1><p>${body}</p></body></html>`

export default defineEventHandler(async (event) => {
	setHeaders(event, {
		"content-type": "text/html; charset=utf-8",
		"cache-control": "no-store",
		"content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
	})
	const query = getQuery(event)
	const state = typeof query.state === "string" ? query.state : ""
	const code = typeof query.code === "string" ? query.code : ""
	if (!state || !code) {
		setResponseStatus(event, 400)
		return page("連携を中止しました", "Cloudflare での許可が完了していません。Avatance から再度連携してください。")
	}
	try {
		await useApp().seller.hosting.finish(state, code)
		return page("Cloudflare と連携しました", "このタブを閉じて、Avatance に戻ってください。")
	} catch (error) {
		if (!(error instanceof UserError)) logError(error)
		setResponseStatus(event, 400)
		return page(
			"連携に失敗しました",
			error instanceof UserError ? error.message.replace(/[&<>"']/g, "") : "予期しないエラーが発生しました。",
		)
	}
})
