import { ItemsRequest, type ItemsResponse } from "@avatance/shared"

export default handle(async (event): Promise<ItemsResponse> => {
	checkProtocol(event)
	const { itemIds } = ItemsRequest.parse(await readJson(event))
	const { booth } = useApp().lib
	return {
		items: Object.fromEntries(
			[...new Set(itemIds)].flatMap((itemId) => {
				const state = booth.state(itemId)
				return state ? [[itemId, state]] : []
			}),
		),
	}
})
