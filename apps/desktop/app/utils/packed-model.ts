import type { FileMesh, ModelFile } from "./model-file"

interface PackedSurface {
	points: Float64Array<ArrayBuffer>
	corners: Int32Array<ArrayBuffer>
	slots: Int32Array<ArrayBuffer>
	uvs: Float32Array<ArrayBuffer>
}
export interface PackedModel extends Omit<ModelFile, "meshes"> {
	meshes: (Omit<FileMesh, "surface"> & { surface: PackedSurface })[]
}

function packSurface({ points, corners, slots, uvOf }: FileMesh["surface"]): PackedSurface {
	const uvs = new Float32Array(corners.length * 2)
	for (let corner = 0; corner < corners.length; corner++) {
		const raw = corners[corner]!
		uvs.set(uvOf(raw < 0 ? ~raw : raw, corner), corner * 2)
	}
	return { points: Float64Array.from(points), corners: Int32Array.from(corners), slots: Int32Array.from(slots), uvs }
}

export const packModel = ({ meshes, ...file }: ModelFile): PackedModel => ({
	...file,
	meshes: meshes.map((mesh) => ({ ...mesh, shapes: [], surface: packSurface(mesh.surface) })),
})

export const unpackModel = ({ meshes, ...file }: PackedModel): ModelFile => ({
	...file,
	meshes: meshes.map(({ surface: { uvs, ...surface }, ...mesh }) => ({
		...mesh,
		surface: { ...surface, uvOf: (_, corner) => [uvs[corner * 2]!, uvs[corner * 2 + 1]!] },
	})),
})

export const buffersOfModel = ({ meshes }: PackedModel) =>
	meshes.flatMap(({ surface }) => Object.values(surface).map((values) => values.buffer))
