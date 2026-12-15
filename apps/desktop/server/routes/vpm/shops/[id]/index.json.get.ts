import { Id } from "../../../../lib/ids"

export default handle((event) => {
	const { delivery } = useApp()
	const id = Id.parse(getRouterParam(event, "id"))
	const listing = delivery.vpm.index(`http://${getHeader(event, "host")}`, id)
	delivery.vpm.repositories.fetched(id)
	return listing
})
