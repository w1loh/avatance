const saved = new URLSearchParams(location.search).get("theme")
document.documentElement.dataset.theme =
	saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
const still = matchMedia("(prefers-reduced-motion: reduce)").matches
let ended = still
let next = ""

function leave() {
	if (next && !still) document.body.classList.add("leave")
}
function advance() {
	if (!ended || !next) return
	leave()
	location.replace(next)
}
function enter(url) {
	next = url
	advance()
}
function finish() {
	ended = true
	advance()
}
addEventListener("DOMContentLoaded", () => {
	const cat = document.getElementById("cat")
	if (still) {
		cat.setCurrentTime(10)
		cat.pauseAnimations()
	}
	setTimeout(leave, 1150)
	setTimeout(finish, 1300)
})
addEventListener("click", (event) => {
	const command = event.target.dataset.command
	if (command) window.__TAURI_INTERNALS__.invoke(`plugin:window|${command}`, { label: "main" })
	else if (event.target.closest("main")) finish()
})
addEventListener("contextmenu", (event) => event.preventDefault())
