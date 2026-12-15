import { LibraryRequest } from "@avatance/shared"

export default handle(async (event) => {
	checkProtocol(event)
	const { lib } = useApp()
	const request = LibraryRequest.parse(await readJson(event))
	return { files: lib.booth.seeLibrary(request), wanted: lib.booth.wanted(request.products.map((p) => p.itemId)) }
})
