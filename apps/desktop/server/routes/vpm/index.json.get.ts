export default handle((event) => {
	const { delivery } = useApp()
	const listing = delivery.vpm.index(`http://${getHeader(event, "host")}`)
	delivery.vpm.repositories.fetched()
	return listing
})
