import { PairRequest } from "@avatance/shared"

export default handle(async (event) => {
	checkProtocol(event)
	const { code } = PairRequest.parse(await readJson(event, 1024))
	return { token: useApp().lib.access.finishPairing(code, getHeader(event, "origin")!) }
})
