export default defineNitroPlugin((nitro) => {
	nitro.hooks.hook("render:response", (response) => {
		if (typeof response.body === "string")
			response.headers = { ...response.headers, "content-security-policy": contentPolicy(response.body) }
	})
})
