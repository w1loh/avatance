import { guidOf } from "./fixtures"

export const yaml = (body: string) => `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n${body}`
export const ref = (id: string | number, path: string) => `{fileID: ${id}, guid: ${guidOf(path)}, type: 3}`
export const spot = (id: number, name: string, father: number, [x, y, z] = [0, 0, 0], scale = 1) => `--- !u!1 &${id}
GameObject:
  m_Name: ${name}
  m_IsActive: 1
--- !u!4 &${id + 1}
Transform:
  m_GameObject: {fileID: ${id}}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: ${x}, y: ${y}, z: ${z}}
  m_LocalScale: {x: ${scale}, y: ${scale}, z: ${scale}}
  m_Father: {fileID: ${father}}
`
export const renderer = (id: number, mesh: string, bones: number[] = []) => `--- !u!137 &${id + 2}
SkinnedMeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  m_Mesh: ${mesh}
  m_Bones:${bones.length ? "" : " []"}
${bones.map((bone) => `  - {fileID: ${bone}}\n`).join("")}`
export const instance = (id: number, source: string, changes: string, father = 0) => `--- !u!1001 &${id}
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: ${father}}
    m_Modifications:
${changes}    m_RemovedComponents: []
  m_SourcePrefab: ${ref(100100000, source)}
`
export const change = (
	target: string | number,
	source: string,
	property: string,
	value: number | string,
	to = "{fileID: 0}",
) =>
	`    - target: ${ref(target, source)}\n      propertyPath: ${property}\n      value: ${value}\n      objectReference: ${to}\n`
