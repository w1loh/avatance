import { mixIds, toId } from "../../shared/unity-yaml"
import { xxhash64 } from "./xxhash"

const TYPES = {
	GameObject: 1,
	Transform: 4,
	MeshRenderer: 23,
	MeshFilter: 33,
	Mesh: 43,
	SkinnedMeshRenderer: 137,
}
export type UnityType = keyof typeof TYPES

export const ROOT = "//RootNode"
export const unityId = (type: UnityType, path: string) => String(toId(xxhash64(`Type:${type}->${path}0`)))
export const mixId = (id: string, key: string) => String(mixIds(BigInt(id), BigInt(key)))

export const newFinder = (ids: Record<string, string>) => (type: UnityType, below: string[]) => {
	const name = below.at(-1) ?? ROOT
	const place = [`${ROOT}/root`, ...below].join("/")
	return ids[`${TYPES[type]}:${name}`] ?? unityId(type, type === "GameObject" ? place : `${place}/${type}`)
}
