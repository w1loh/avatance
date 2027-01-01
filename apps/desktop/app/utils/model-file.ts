import type { Shape, Skin } from "./deform"
import { openFbx } from "./fbx"
import type { Mat, Vec } from "./matrix"
import { isOmochi, openOmochi } from "./omochi"

export interface MeshSurface {
	points: ArrayLike<number>
	corners: ArrayLike<number>
	slots: ArrayLike<number>
	uvOf: (vertex: number, corner: number) => [number, number]
}

export interface FileMesh {
	surface: MeshSurface
	matrix: Mat
	path: string[]
	materials: string[]
	order: number[]
	node: number
	skin: Skin | null
	shapes: Shape[]
}

export interface Bone {
	name: string
	parent: number
	position: Vec
}

export interface ModelFile {
	meshes: FileMesh[]
	bones: Bone[]
	collapsed: boolean
	named: boolean
	unit: number
}

export const openModel = (data: Uint8Array): ModelFile => (isOmochi(data) ? openOmochi(data) : openFbx(data))
