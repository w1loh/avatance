import type { Route } from "../utils/route"

export default (route: Route) => {
	route("get", "/fitting/:id", (event) => useApp().lib.fittings.get(param(event)))
}
