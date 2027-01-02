import { guidOf } from "./model.mjs"

const ROOT = "Assets/天体観測"
const COLORS = {
	床: [0.52, 0.36, 0.24],
	壁: [0.86, 0.84, 0.8],
	天井: [0.3, 0.33, 0.45],
	棚: [0.36, 0.24, 0.17],
	布: [0.27, 0.36, 0.56],
	敷物: [0.72, 0.68, 0.58],
	金属: [0.75, 0.76, 0.8],
	葉: [0.3, 0.52, 0.33],
	本: [0.72, 0.34, 0.28],
	灯り: [0.98, 0.87, 0.6],
	ガラス: [0.6, 0.78, 0.95, 0.35],
}
const MESHES = { 箱: 10202, 筒: 10206, 球: 10207 }
const tilted = (degrees) => Math.sin((degrees * Math.PI) / 360)

const box = (color, at, size, lean) => ["箱", color, at, size, lean]
const PARTS = [
	box("床", [0, -0.05, 0], [10, 0.1, 8]),
	box("天井", [0, 3.05, 0], [10.2, 0.1, 8.2]),
	box("壁", [-5.05, 1.5, 0], [0.1, 3, 8]),
	box("壁", [5.05, 1.5, 0], [0.1, 3, 8]),
	box("壁", [0, 1.5, -4.05], [10.2, 3, 0.1]),
	box("壁", [-3.5, 1.5, 4.05], [3.2, 3, 0.1]),
	box("壁", [3.5, 1.5, 4.05], [3.2, 3, 0.1]),
	box("壁", [0, 0.3, 4.05], [3.8, 0.6, 0.1]),
	box("ガラス", [0, 1.7, 4.05], [3.8, 2.2, 0.04]),
	box("敷物", [-0.6, 0.02, 0.4], [3.6, 0.04, 2.8]),
	box("布", [-2.2, 0.3, 0.4], [0.9, 0.5, 2.4]),
	box("布", [-2.6, 0.75, 0.4], [0.25, 0.6, 2.4]),
	box("布", [-2.2, 0.65, -0.75], [0.9, 0.25, 0.2]),
	box("布", [-2.2, 0.65, 1.55], [0.9, 0.25, 0.2]),
	box("棚", [-0.6, 0.42, 0.4], [1, 0.06, 1.4]),
	box("棚", [-0.6, 0.2, 0.4], [0.7, 0.4, 0.1]),
	box("棚", [4.75, 1.1, -1.4], [0.45, 0.05, 3]),
	box("棚", [4.75, 0.6, -1.4], [0.45, 0.05, 3]),
	box("棚", [4.75, 1.6, -1.4], [0.45, 0.05, 3]),
	box("棚", [4.75, 0.8, -2.95], [0.45, 1.65, 0.06]),
	box("棚", [4.75, 0.8, 0.15], [0.45, 1.65, 0.06]),
	...Array.from({ length: 20 }, (_, i) =>
		box(
			["本", "布", "敷物", "葉"][i % 4],
			[4.72, [0.78, 1.28][i % 2] + (i % 3) * 0.02, -2.7 + i * 0.13],
			[0.28, 0.3 + (i % 3) * 0.04, 0.08],
		),
	),
	["筒", "金属", [2.2, 0.55, 2.6], [0.07, 0.55, 0.07]],
	["筒", "布", [2.2, 1.25, 2.6], [0.24, 0.75, 0.24], 55],
	["筒", "金属", [2.2, 0.03, 2.6], [0.7, 0.03, 0.7]],
	["筒", "棚", [-4.3, 0.25, 3.3], [0.5, 0.25, 0.5]],
	["球", "葉", [-4.3, 1, 3.3], [0.95, 1.2, 0.95]],
	["筒", "棚", [4.3, 0.2, 3.3], [0.4, 0.2, 0.4]],
	["球", "葉", [4.3, 0.75, 3.3], [0.7, 0.9, 0.7]],
	box("棚", [1.2, 0.72, -3.5], [2, 0.06, 0.8]),
	box("棚", [0.3, 0.35, -3.5], [0.06, 0.7, 0.7]),
	box("棚", [2.1, 0.35, -3.5], [0.06, 0.7, 0.7]),
	["球", "灯り", [0.6, 1, -3.6], [0.3, 0.3, 0.3]],
	["球", "本", [1.7, 0.95, -3.5], [0.38, 0.38, 0.38]],
]

const vector = ([x, y, z]) => `{x: ${x}, y: ${y}, z: ${z}}`
const placed = (id, name, at, size, lean = 0) => `--- !u!1 &${id}
GameObject:
  m_Name: ${name}
  m_IsActive: 1
--- !u!4 &${id + 1}
Transform:
  m_GameObject: {fileID: ${id}}
  m_LocalRotation: {x: ${tilted(lean)}, y: 0, z: 0, w: ${Math.sqrt(1 - tilted(lean) ** 2)}}
  m_LocalPosition: ${vector(at)}
  m_LocalScale: ${vector(size)}
  m_Father: {fileID: 0}
`
const material = (name) => `${ROOT}/${name}.mat`
const shaped = ([shape, color, at, size, lean], index) => {
	const id = 1000 + index * 10
	return `${placed(id, `${color} ${index}`, at, size, lean)}--- !u!33 &${id + 2}
MeshFilter:
  m_GameObject: {fileID: ${id}}
  m_Mesh: {fileID: ${MESHES[shape]}, guid: 0000000000000000e000000000000000, type: 0}
--- !u!23 &${id + 3}
MeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  m_Materials:
  - {fileID: 2100000, guid: ${guidOf(material(color))}, type: 2}
`
}

export const worldScene = (name) => `${ROOT}/${name}.unity`

export const worldFiles = (name) => ({
	...Object.fromEntries(
		Object.entries(COLORS).map(([color, [r, g, b, a = 1]]) => [
			material(color),
			`%YAML 1.1\n--- !u!21 &2100000\nMaterial:\n  m_Name: ${color}\n  m_CustomRenderQueue: ${a < 1 ? 3000 : -1}\n  m_SavedProperties:\n    m_Colors:\n    - _Color: {r: ${r}, g: ${g}, b: ${b}, a: ${a}}\n`,
		]),
	),
	[worldScene(name)]:
		`%YAML 1.1\n${PARTS.map(shaped).join("")}${placed(10, "VRCWorld", [0, 0, -1.5], [1, 1, 1])}--- !u!114 &12
MonoBehaviour:
  m_GameObject: {fileID: 10}
  m_Enabled: 1
  spawns:
  - {fileID: 11}
  RespawnHeightY: -100
`,
})
