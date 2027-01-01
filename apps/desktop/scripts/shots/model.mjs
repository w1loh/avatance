import { createHash } from "node:crypto"
import { unityId } from "../../app/utils/unity-id.ts"
import { fbx, mesh } from "./fbx.mjs"

export const guidOf = (text) => createHash("md5").update(text).digest("hex")

const SIDES = [
	["L", 1],
	["R", -1],
]
const torso = (m, grow, hem, flare) => {
	m.tube("Spine", [0, 92, 0], [0, 112, 0], 11.5 + grow, 12.5 + grow, { depth: 0.8 })
	m.tube("Chest", [0, 111, 0], [0, 129, 0], 12.5 + grow, 14 + grow, { depth: 0.8 })
	m.tube("Hips", [0, hem, 0], [0, 94, 0], flare, 11.5 + grow, { depth: 0.85, caps: false })
}
const sleeves = (m, grow, end) => {
	for (const [side, x] of SIDES) {
		m.ball(`Upper Arm.${side}`, [x * 17, 126, 0], 4.6 + grow)
		m.tube(`Upper Arm.${side}`, [x * 17, 126, 0], [x * Math.min(end, 45), 126, 0], 4.2 + grow, 3.8 + grow)
		if (end > 45) m.tube(`Lower Arm.${side}`, [x * 44, 126, 0], [x * end, 126, 0], 3.8 + grow, 3.4 + grow * 1.6)
	}
}
const chain = (m, bone, points, radius) =>
	points.slice(1).forEach((to, i) => m.tube(bone, points[i], to, radius, radius, { segments: 8, rings: 1 }))
const arc = (count, from, to, at) => Array.from({ length: count + 1 }, (_, i) => at(from + ((to - from) * i) / count))

const SKIN = [0.93, 0.8, 0.73]
const body = {
	Body: [
		SKIN,
		(m) => {
			m.ball("Head", [0, 146, 0], 11)
			m.tube("Neck", [0, 127, 0], [0, 137, 0], 4, 4)
			m.tube("Spine", [0, 92, 0], [0, 112, 0], 11, 12, { depth: 0.8 })
			m.tube("Chest", [0, 111, 0], [0, 128, 0], 12, 13.5, { depth: 0.8 })
			m.ball("Hips", [0, 90, 0], 12, { depth: 0.85 })
			for (const [side, x] of SIDES) {
				m.ball(`Upper Arm.${side}`, [x * 17, 126, 0], 4.5)
				m.tube(`Upper Arm.${side}`, [x * 17, 126, 0], [x * 44, 126, 0], 4, 3.4)
				m.ball(`Lower Arm.${side}`, [x * 44, 126, 0], 3.4)
				m.tube(`Lower Arm.${side}`, [x * 44, 126, 0], [x * 69, 126, 0], 3.4, 2.6)
				m.ball(`Hand.${side}`, [x * 73, 126, 0], 3.8)
				m.tube(`Upper Leg.${side}`, [x * 8, 88, 0], [x * 8, 48, 0], 6.4, 4.7)
				m.ball(`Lower Leg.${side}`, [x * 8, 48, 0], 4.7)
				m.tube(`Lower Leg.${side}`, [x * 8, 48, 0], [x * 8, 6, 0], 4.6, 3.4)
				m.tube(`Foot.${side}`, [x * 8, 4, -3], [x * 8, 3, 11], 4, 3.2)
			}
		},
	],
	Wear: [[0.94, 0.94, 0.95], (m) => torso(m, 0.8, 76, 14)],
}
const hair = (m) => m.ball("Head", [0, 148.5, -2.2], 11.8)

const SHAPES = {
	アバターA: () => body,
	アバターB: () => body,
	アバターC: () => body,
	セーラー服セット: (main) => ({
		Dress: [main, (m) => (torso(m, 2, 58, 26), sleeves(m, 1.2, 40))],
		Collar: [
			[0.95, 0.96, 0.98],
			(m) => {
				m.tube("Chest", [0, 122, 0], [0, 131, 0], 17, 7, { depth: 0.85, caps: false })
				m.ball("Chest", [0, 119, 14], 2.6)
			},
		],
	}),
	ロングコート: (main) => ({ Coat: [main, (m) => (torso(m, 2.6, 34, 25), sleeves(m, 1.6, 68))] }),
	夏祭りの浴衣: (main) => ({
		Yukata: [main, (m) => (torso(m, 2, 9, 17), sleeves(m, 2.2, 66))],
		Obi: [
			[0.86, 0.66, 0.32],
			(m) => m.tube("Spine", [0, 97, 0], [0, 111, 0], 15.4, 15.6, { depth: 0.82, caps: false }),
		],
	}),
	ツインテール: (main) => ({
		Hair: [
			main,
			(m) => {
				hair(m)
				for (const [, x] of SIDES) {
					m.ball("Head", [x * 13, 152, -4], 3.6)
					m.tube("Head", [x * 14, 152, -4], [x * 22, 132, -7], 3.4, 5)
					m.tube("Head", [x * 22, 132, -7], [x * 24, 102, -9], 5, 1)
				}
			},
		],
	}),
	ショートボブ: (main) => ({
		Hair: [
			main,
			(m) => (hair(m), m.tube("Head", [0, 134, -4], [0, 149, -3], 11, 12, { depth: 0.85, caps: false })),
		],
	}),
	編み上げブーツ: (main) => ({
		Boots: [
			main,
			(m) => {
				for (const [side, x] of SIDES) {
					m.tube(`Lower Leg.${side}`, [x * 8, 5, 0], [x * 8, 34, 0], 4.8, 5.6)
					m.tube(`Foot.${side}`, [x * 8, 4.4, -4], [x * 8, 3.6, 13], 5, 4.2)
				}
			},
		],
	}),
	丸眼鏡: (main) => ({
		Glasses: [
			main,
			(m) => {
				for (const [, x] of SIDES)
					chain(
						m,
						"Head",
						arc(20, 0, Math.PI * 2, (t) => [x * 4.8 + Math.cos(t) * 3.7, 146 + Math.sin(t) * 3.7, 11.4]),
						0.5,
					)
				chain(
					m,
					"Head",
					[
						[-1.1, 146.5, 11.4],
						[1.1, 146.5, 11.4],
					],
					0.5,
				)
			},
		],
	}),
	猫耳ヘッドホン: (main) => ({
		Headphones: [
			main,
			(m) => {
				chain(
					m,
					"Head",
					arc(20, 0, Math.PI, (t) => [Math.cos(t) * 13, 147 + Math.sin(t) * 14, 0]),
					1.1,
				)
				for (const [, x] of SIDES) {
					m.ball("Head", [x * 12.4, 146, 0], 4.4)
					m.tube("Head", [x * 7.5, 157, 0], [x * 9.5, 167, 0], 3.8, 0.3)
				}
			},
		],
	}),
	革の肩掛け鞄: (main) => ({
		Bag: [
			main,
			(m) => {
				m.tube("Hips", [20, 76, 3], [20, 90, 3], 8, 7.4, { depth: 0.55 })
				for (const z of [-13, 13]) m.tube("Chest", [-11, 129, z * 0.7], [18, 89, z], 0.9, 0.9)
			},
		],
	}),
	魔法の杖: (main) => ({
		Wand: [
			main,
			(m) => (m.tube("Hand.R", [-73, 90, 0], [-73, 150, 0], 0.9, 0.9), m.ball("Hand.R", [-73, 154, 0], 5)),
		],
	}),
	肌テクスチャ: () => null,
}
const plain = (main) => ({ Dress: [main, (m) => torso(m, 2, 58, 26)] })

const material = ([r, g, b], mark) => `%YAML 1.1
--- !u!21 &2100000
Material:
  m_Name: Main
  m_SavedProperties:
    m_Floats:
    - _Cutoff: 0.5
    m_Colors:
    - _Color: {r: ${r}, g: ${g}, b: ${b}, a: 1}
# ${mark}
`
const looks = (name, main) => Object.entries((SHAPES[name] ?? plain)(main) ?? {})
const paintName = (i) => (i ? "Sub" : "Main")
const paint = (name, i) => `Assets/${name}/Material/${paintName(i)}.mat`

const prefab = (name, version) =>
	`%YAML 1.1\n${looks(name)
		.map(([part], i) => {
			const id = (k) => 1000 * (i + 1) + k
			const file = (fileId, path) => `{fileID: ${fileId}, guid: ${guidOf(path)}, type: 3}`
			return `--- !u!1 &${id(0)}
GameObject:
  m_Name: ${part}
  m_IsActive: 1
--- !u!4 &${id(1)}
Transform:
  m_GameObject: {fileID: ${id(0)}}
  m_Father: {fileID: 0}
--- !u!137 &${id(2)}
SkinnedMeshRenderer:
  m_GameObject: {fileID: ${id(0)}}
  m_Enabled: 1
  m_Materials:
  - ${file(2100000, paint(name, i))}
  m_Mesh: ${file(unityId("Mesh", part), `Assets/${name}/Model.fbx`)}
`
		})
		.join("")}# ${version}\n`

export function assets(name, version, color = "#a8bddb") {
	const main = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
	const parts = looks(name, main)
	if (!parts.length) return { [paint(name, 0)]: material(main, name + version) }
	const shapes = parts.map(([part, [, draw]], i) => {
		const m = mesh()
		draw(m)
		return { name: part, paint: paintName(i), ...m }
	})
	return {
		[`Assets/${name}/Model.fbx`]: fbx(shapes) + `; ${name}${version}\n`,
		[`Assets/${name}/Prefab/${name}.prefab`]: prefab(name, version),
		...Object.fromEntries(parts.map(([, [color]], i) => [paint(name, i), material(color, name + version)])),
	}
}
