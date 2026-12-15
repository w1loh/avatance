import { DetailsRequest, type DetailsResponse } from "@avatance/shared"

export default handle(async (event): Promise<DetailsResponse> => {
	checkProtocol(event)
	const input = DetailsRequest.parse(await readJson(event))
	const { booth } = useApp().lib
	return { wanted: await booth.addDetails(input), item: booth.state(input.itemId) }
})
