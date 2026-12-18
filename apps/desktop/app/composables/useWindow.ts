type Invoke = (command: string, args?: Record<string, unknown>) => Promise<any>
const invoke = (window as { __TAURI_INTERNALS__?: { invoke: Invoke } }).__TAURI_INTERNALS__?.invoke
const maximized = ref(false)
const call = (command: string, args = {}) =>
	invoke?.(`plugin:window|${command}`, { label: "main", ...args }).catch(() => {})

async function update() {
	maximized.value = (await call("is_maximized")) === true
}

export const invokeApp = <T>(command: string, args?: Record<string, unknown>): Promise<T> | null =>
	invoke ? invoke(command, args) : null

export const setWindowTheme = (value: string | null) => call("set_theme", { value })

const EDITABLE = "input:not([type=checkbox], [type=file]), textarea"
const RELOAD = new Set(["r", "p", "s", "g", "j", "u", "o"])

let focusSearch: (() => void) | null = null
let dispose: (() => void) | null = null

function onKey(event: KeyboardEvent) {
	if (isComposing(event)) return
	const key = event.key.toLowerCase()
	const control = event.ctrlKey && !event.altKey
	if (control && key === "f") {
		event.preventDefault()
		focusSearch?.()
	} else if (
		invoke &&
		(["f3", "f5", "f7", "browserback", "browserforward", "browserrefresh"].includes(key) ||
			(control && RELOAD.has(key)) ||
			(event.altKey && ["arrowleft", "arrowright"].includes(key)))
	) {
		event.preventDefault()
	}
}
function onMouse(event: MouseEvent) {
	if (event.button === 3 || event.button === 4) event.preventDefault()
}
function onMenu(event: MouseEvent) {
	const target = event.target as Element
	if (!target.closest(EDITABLE) && !getSelection()?.toString()) event.preventDefault()
}

function listen() {
	const native = invoke ? (["mousedown", "mouseup", "auxclick"] as const) : []
	window.addEventListener("resize", update)
	window.addEventListener("keydown", onKey)
	for (const type of native) window.addEventListener(type, onMouse)
	if (invoke) window.addEventListener("contextmenu", onMenu)
	return () => {
		window.removeEventListener("resize", update)
		window.removeEventListener("keydown", onKey)
		for (const type of native) window.removeEventListener(type, onMouse)
		window.removeEventListener("contextmenu", onMenu)
	}
}

export function useWindow() {
	return {
		native: !!invoke,
		maximized,
		minimize: () => call("minimize"),
		toggleMaximize: () => call("toggle_maximize"),
		close: () => call("close"),
		install(focus: () => void) {
			focusSearch = focus
			void update()
			const saved = localStorage.getItem("theme")
			if (saved) void setWindowTheme(saved)
			dispose ??= listen()
			return () => {
				if (focusSearch !== focus) return
				focusSearch = null
				dispose?.()
				dispose = null
			}
		},
	}
}
