export default defineNitroPlugin((nitro) => {
	const run = () => routine().catch(logError)
	const start = setTimeout(run, 1000)
	const timer = setInterval(run, 60 * 60_000)
	const idle = setInterval(() => idleScan().catch(logError), 3 * 60_000)
	const watch = setInterval(() => {
		try {
			checkConflicts()
		} catch (error) {
			logError(error)
		}
	}, 60_000)
	nitro.hooks.hook("close", () => {
		clearTimeout(start)
		clearInterval(timer)
		clearInterval(idle)
		clearInterval(watch)
		closeApp()
	})
})
