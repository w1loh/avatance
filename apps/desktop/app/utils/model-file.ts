import type { Shape, Skin } from "./deform"
import { openFbx } from "./fbx"
import type { Mat, Vec } from "./matrix"
import { isOmochi, openOmochi } from "./omochi"
import { isUnityText, openUnityMesh } from "./unity-mesh"

export interface MeshSurface {
	points: ArrayLike<number>
	corners: ArrayLike<number>
	slots: ArrayLike<number>
	uvOf: (vertex: number, corner: number) => [number, number]
}

export interface FileMesh {
	id?: string
	surface: MeshSurface
	matrix: Mat
	path: string[]
	materials: string[]
	order: number[]
	node: number
	skin: Skin | null
	shapes: Shape[]
}

export interface Snap {
	to: string | null
	position: boolean
	rotation: boolean
	from: Mat
}

export interface Bone {
	name: string
	parent: number
	position: Vec
	world?: Mat
	snap?: Snap
}

export interface FileBone extends Bone {
	world: Mat
	hash?: number
}

export interface ModelFile {
	meshes: FileMesh[]
	bones: FileBone[]
	collapsed: boolean
	named: boolean
	unit: number
}

export function openModel(data: Uint8Array): ModelFile {
	if (isOmochi(data)) return openOmochi(data)
	return isUnityText(data) ? openUnityMesh(data) : openFbx(data)
}
