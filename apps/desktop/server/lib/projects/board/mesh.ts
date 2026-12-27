import type { Slab } from "../../../../shared/slab"
import { HEADER, OWNER } from "./yaml"

const STRIDE = 24
const CHANNELS = 14
export const MESH_ID = 4300000

export function meshAsset(name: string, { positions, normals, triangles }: Slab): string {
	const count = positions.length / 3
	const vertices = Buffer.alloc(count * STRIDE)
	for (let i = 0; i < count * 3; i++) {
		const at = Math.floor(i / 3) * STRIDE + (i % 3) * 4
		vertices.writeFloatLE(positions[i]!, at)
		vertices.writeFloatLE(normals[i]!, at + 12)
	}
	const indices = Buffer.alloc(triangles.length * 2)
	triangles.forEach((index, i) => indices.writeUInt16LE(index, i * 2))
	const reach = [0, 1, 2].map((axis) => {
		const values = positions.filter((_, i) => i % 3 === axis)
		return [Math.min(...values), Math.max(...values)] as const
	})
	const vector = (values: number[]) => `{x: ${values[0]}, y: ${values[1]}, z: ${values[2]}}`
	const bounds = (indent: string) =>
		`${indent}m_Center: ${vector(reach.map(([min, max]) => (min + max) / 2))}
${indent}m_Extent: ${vector(reach.map(([min, max]) => (max - min) / 2))}`
	const channels = Array.from({ length: CHANNELS }, (_, i) => {
		const [offset, size] = i === 0 ? [0, 3] : i === 1 ? [12, 3] : [0, 0]
		return `
    - stream: 0
      offset: ${offset}
      format: 0
      dimension: ${size}`
	})
	return `${HEADER}--- !u!43 &${MESH_ID}
Mesh:
${OWNER}  m_Name: ${name}
  serializedVersion: 10
  m_SubMeshes:
  - serializedVersion: 2
    firstByte: 0
    indexCount: ${triangles.length}
    topology: 0
    baseVertex: 0
    firstVertex: 0
    vertexCount: ${count}
    localAABB:
${bounds("      ")}
  m_Shapes:
    vertices: []
    shapes: []
    channels: []
    fullWeights: []
  m_BindPose: []
  m_BoneNameHashes: 
  m_RootBoneNameHash: 0
  m_BonesAABB: []
  m_VariableBoneCountWeights:
    m_Data: 
  m_MeshCompression: 0
  m_IsReadable: 1
  m_KeepVertices: 0
  m_KeepIndices: 0
  m_IndexFormat: 0
  m_IndexBuffer: ${indices.toString("hex")}
  m_VertexData:
    serializedVersion: 3
    m_VertexCount: ${count}
    m_Channels:${channels.join("")}
    m_DataSize: ${vertices.length}
    _typelessdata: ${vertices.toString("hex")}
  m_LocalAABB:
${bounds("    ")}
  m_MeshUsageFlags: 0
  m_BakedConvexCollisionMesh: 
  m_BakedTriangleCollisionMesh: 
  m_MeshMetrics[0]: 1
  m_MeshMetrics[1]: 1
  m_MeshOptimizationFlags: 1
  m_StreamData:
    serializedVersion: 2
    offset: 0
    size: 0
    path: 
`
}
