import files from "../handlers/files"
import fitting from "../handlers/fitting"
import indexes from "../handlers/indexes"
import labels from "../handlers/labels"
import motions from "../handlers/motions"
import products from "../handlers/products"
import projects from "../handlers/projects"
import releases from "../handlers/releases"
import seller from "../handlers/seller"
import sets from "../handlers/sets"
import system from "../handlers/system"
import { UserError } from "../lib/errors"
import type { Route } from "../utils/route"

const router = createRouter()
const route: Route = (method, path, run) => {
	router[method](path, handle(run))
}
for (const register of [system, files, projects, products, labels, motions, sets, releases, indexes, seller, fitting])
	register(route)
router.use(
	"/**",
	handle(() => {
		throw new UserError("見つかりません。", 404)
	}),
)

export default useBase("/api", router.handler)
