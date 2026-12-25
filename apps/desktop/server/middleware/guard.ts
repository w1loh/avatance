import { EXTENSION_IDS } from "@avatance/shared"
import { safeEqual } from "../lib/hash"

const COOKIE = "avatance"
const AUTH = '<!doctype html><meta name="color-scheme" content="light dark"><script>location.replace("/")</script>'

export default defineEventHandler((event) => {
	const deny = (status: number) => {
		setResponseStatus(event, status)
		return { error: { message: "この操作は許可されていません。", detail: null } }
	}
	const port = event.node.req.socket.localPort
	const host = getHeader(event, "host")
	if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return deny(403)
	setHeader(event, "x-content-type-options", "nosniff")
	const path = event.node.req.url ?? "/"
	const route = path.split("?")[0]!
	if (!/^\/(?!\/)[^/%]*(\/|$)/.test(route) || /[\\#]|\/(\.|%2e){1,2}(\/|$)/i.test(route)) return deny(400)
	const { pathname, searchParams } = new URL(path, `http://${host}`)

	const allow = (check: () => boolean) => {
		try {
			return check() ? undefined : deny(401)
		} catch (error) {
			logError(error)
			return deny(503)
		}
	}
	if (pathname.startsWith("/vpm/")) return allow(() => safeEqual(bearer(event), useApp().lib.access.vpmToken()))

	const origin = getHeader(event, "origin")
	if (pathname.startsWith("/ext/")) {
		if (!origin || !EXTENSION_IDS.some((id) => origin === `chrome-extension://${id}`)) return deny(403)
		setHeaders(event, { "access-control-allow-origin": origin, vary: "origin" })
		if (event.method === "OPTIONS") {
			setHeaders(event, {
				"access-control-allow-methods": "POST",
				"access-control-allow-headers": "authorization, content-type, x-avatance-protocol",
			})
			return sendNoContent(event)
		}
		if (event.method !== "POST") return deny(405)
		return pathname === "/ext/pair"
			? undefined
			: allow(() => {
					const known = useApp().lib.access.checkExtension(origin, bearer(event))
					if (known) heardExtension()
					return known
				})
	}

	setHeaders(event, {
		"x-frame-options": "DENY",
		"cross-origin-resource-policy": "same-origin",
		"referrer-policy": "no-referrer",
	})
	const token = process.env.AVATANCE_UI_TOKEN
	if (token && pathname === "/auth") {
		if (!safeEqual(searchParams.get("token") ?? "", token)) return deny(403)
		setCookie(event, COOKIE, token, { httpOnly: true, sameSite: "strict", path: "/" })
		setHeaders(event, {
			"content-type": "text/html; charset=utf-8",
			"content-security-policy": contentPolicy(AUTH),
		})
		return AUTH
	}
	if (pathname === "/oauth/cloudflare") return event.method === "GET" ? undefined : deny(405)
	const site = getHeader(event, "sec-fetch-site")
	const own = (!site || site === "same-origin" || site === "none") && (!origin || origin === `http://${host}`)
	if (!own && (pathname.startsWith("/api/") || !["GET", "HEAD"].includes(event.method))) return deny(403)
	if (!token) return import.meta.dev || process.env.AVATANCE_OPEN_UI === "1" ? undefined : deny(401)
	if (!safeEqual(getCookie(event, COOKIE) ?? "", token)) return deny(401)
})
