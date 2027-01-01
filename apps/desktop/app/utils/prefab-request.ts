import type { FittingPrefab } from "../../shared/types"
import type { ModelRequest } from "../workers/model"

export const samePrefab = (a: FittingPrefab, b: FittingPrefab) =>
	a.hash === b.hash && a.package === b.package && a.path === b.path

export const prefabRequest = ({ hash, package: pack, path }: FittingPrefab): ModelRequest => ({
	base: `/api/files/${hash}`,
	path,
	pack,
	prefab: true,
})
