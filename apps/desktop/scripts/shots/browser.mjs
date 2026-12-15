import { spawn } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function browser(width = 1280, height = 800) {
	const port = 9400 + Math.floor(Math.random() * 300)
	const profile = mkdtempSync(join(tmpdir(), "avatance-shots-edge-"))
	const proc = spawn(
		EDGE,
		[
			"--headless=new",
			`--remote-debugging-port=${port}`,
			`--user-data-dir=${profile}`,
			"--no-first-run",
			"--lang=ja",
			`--window-size=${width},${height}`,
			"about:blank",
		],
		{ stdio: "ignore" },
	)
	let page
	for (let i = 0; i < 80 && !page; i++) {
		await sleep(250)
		page = await fetch(`http://127.0.0.1:${port}/json`)
			.then((r) => r.json())
			.then((list) => list.find((t) => t.type === "page"))
			.catch(() => null)
	}
	if (!page) throw new Error("Edge を起動できませんでした。")
	const ws = new WebSocket(page.webSocketDebuggerUrl)
	await new Promise((r) => ws.addEventListener("open", r, { once: true }))
	let n = 0
	const wait = new Map()
	const events = []
	ws.addEventListener("message", ({ data }) => {
		const m = JSON.parse(data)
		if (m.id) {
			wait.get(m.id)?.(m)
			wait.delete(m.id)
		} else events.push(m)
	})
	const send = (method, params = {}) =>
		new Promise((r) => {
			const id = ++n
			wait.set(id, r)
			ws.send(JSON.stringify({ id, method, params }))
		})
	await send("Page.enable")
	await send("Runtime.enable")
	const run = async (expression) => {
		const r = await send("Runtime.evaluate", {
			expression,
			awaitPromise: true,
			returnByValue: true,
			userGesture: true,
		})
		const error = r.result?.exceptionDetails
		if (error) throw new Error(`${expression.slice(0, 160)}: ${error.exception?.description ?? error.text}`)
		return r.result?.result?.value
	}
	const mouse = async (x, y) => {
		for (const type of ["mousePressed", "mouseReleased"])
			await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 })
	}
	const click = async (text, sel = "button, a, label, [role=menuitem], summary") => {
		await run(`(() => {
			const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed')
			const e = all.findLast(e => e.textContent.trim() === ${JSON.stringify(text)}) ?? all.findLast(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))
			if (!e) throw new Error('not found: ' + ${JSON.stringify(text)})
			e.click()
		})()`)
		await sleep(350)
	}
	return {
		send,
		run,
		sleep,
		click,
		mouse,
		events,
		tab: async (text) => {
			const [x, y] = await run(`(() => {
				const e = [...document.querySelectorAll('[role=tab]')].find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))
				const r = e.getBoundingClientRect()
				return [r.x + r.width / 2, r.y + r.height / 2]
			})()`)
			await mouse(x, y)
			await sleep(350)
		},
		goto: async (url) => {
			await send("Page.navigate", { url })
			await sleep(1800)
		},
		close: async () => {
			await send("Browser.close").catch(() => {})
			proc.kill()
			await sleep(500)
			rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
		},
	}
}
