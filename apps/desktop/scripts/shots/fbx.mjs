const BONES = [
	["Hips", -1, [0, 90, 0]],
	["Spine", 0, [0, 100, 0]],
	["Chest", 1, [0, 115, 0]],
	["Neck", 2, [0, 132, 0]],
	["Head", 3, [0, 137, 0]],
	...["L", "R"].flatMap((side, i) => {
		const x = i ? -1 : 1
		const first = 5 + i * 6
		return [
			[`Upper Arm.${side}`, 2, [17 * x, 126, 0]],
			[`Lower Arm.${side}`, first, [44 * x, 126, 0]],
			[`Hand.${side}`, first + 1, [70 * x, 126, 0]],
			[`Upper Leg.${side}`, 0, [8 * x, 88, 0]],
			[`Lower Leg.${side}`, first + 3, [8 * x, 48, 0]],
			[`Foot.${side}`, first + 4, [8 * x, 7, 0]],
		]
	}),
]

const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
const unit = (p) => p.map((v) => v / Math.hypot(...p))

export function mesh() {
	const vertices = []
	const faces = []
	const bones = []
	const bind = (bone, from) => {
		for (let i = from; i < vertices.length / 3; i++) bones[i] = BONES.findIndex(([name]) => name === bone)
	}
	const tube = (bone, a, b, ra, rb, { depth = 1, caps = true, segments = 20, rings = 6 } = {}) => {
		const axis = b.map((v, i) => v - a[i])
		const w = unit(axis)
		const u = unit(cross(w, Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
		const v = cross(w, u)
		const base = vertices.length / 3
		for (let r = 0; r <= rings; r++) {
			const radius = ra + ((rb - ra) * r) / rings
			for (let s = 0; s < segments; s++) {
				const angle = (s / segments) * Math.PI * 2
				const [c, n] = [Math.cos(angle) * radius, Math.sin(angle) * radius]
				vertices.push(
					...a.map((p, i) => p + (axis[i] * r) / rings + (u[i] * c + v[i] * n) * (i === 2 ? depth : 1)),
				)
			}
		}
		for (let r = 0; r < rings; r++)
			for (let s = 0; s < segments; s++) {
				const i = base + r * segments
				const next = (s + 1) % segments
				faces.push([i + s, i + next, i + segments + next, i + segments + s])
			}
		if (caps) {
			const loop = [...Array(segments).keys()]
			faces.push(loop.map((s) => base + s).reverse())
			faces.push(loop.map((s) => base + rings * segments + s))
		}
		bind(bone, base)
	}
	const ball = (bone, [x, y, z], radius, { depth = 1, segments = 24, rings = 14 } = {}) => {
		const base = vertices.length / 3
		vertices.push(x, y + radius, z)
		for (let r = 1; r < rings; r++) {
			const phi = (r / rings) * Math.PI
			for (let s = 0; s < segments; s++) {
				const theta = (s / segments) * Math.PI * 2
				vertices.push(
					x + Math.sin(phi) * Math.cos(theta) * radius,
					y + Math.cos(phi) * radius,
					z + Math.sin(phi) * Math.sin(theta) * radius * depth,
				)
			}
		}
		vertices.push(x, y - radius, z)
		const bottom = base + 1 + (rings - 1) * segments
		for (let s = 0; s < segments; s++) {
			const next = (s + 1) % segments
			faces.push([base, base + 1 + next, base + 1 + s])
			faces.push([bottom, bottom - segments + s, bottom - segments + next])
		}
		for (let r = 0; r < rings - 2; r++)
			for (let s = 0; s < segments; s++) {
				const i = base + 1 + r * segments
				const next = (s + 1) % segments
				faces.push([i + s, i + next, i + segments + next, i + segments + s])
			}
		bind(bone, base)
	}
	return { tube, ball, vertices, faces, bones }
}

const list = (name, values) => `${name}: *${values.length} {\n\t\t\ta: ${values.join(",")}\n\t\t}`
const round = (v) => Math.round(v * 1000) / 1000

export function fbx(parts) {
	const objects = []
	const links = ['"OO",100,0']
	BONES.forEach(([name, parent, at], i) => {
		const from = parent < 0 ? [0, 0, 0] : BONES[parent][2]
		const move = at.map((v, axis) => v - from[axis]).join(",")
		objects.push(`Model: ${200 + i}, "Model::${String(name)}", "LimbNode" {
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",${String(move)}
		}
	}`)
		links.push(`"OO",${200 + i},${parent < 0 ? 100 : 200 + parent}`)
	})
	parts.forEach(({ name, paint, vertices, faces, bones }, i) => {
		const [geometry, model, look, skin] = [1, 2, 3, 4].map((k) => 1000 * (i + 1) + k)
		const indices = faces.flatMap((face) => face.map((v, k) => (k === face.length - 1 ? ~v : v)))
		objects.push(
			`Geometry: ${geometry}, "Geometry::${name}", "Mesh" {
		${list("Vertices", vertices.map(round))}
		${list("PolygonVertexIndex", indices)}
	}`,
			`Model: ${model}, "Model::${name}", "Mesh" {\n\t}`,
			`Material: ${look}, "Material::${paint}", "" {\n\t}`,
			`Deformer: ${skin}, "Deformer::", "Skin" {\n\t}`,
		)
		links.push(`"OO",${geometry},${model}`, `"OO",${model},0`, `"OO",${look},${model}`, `"OO",${skin},${geometry}`)
		for (const bone of new Set(bones)) {
			const cluster = 1000 * (i + 1) + 100 + bone
			const bound = bones.flatMap((b, k) => (b === bone ? [k] : []))
			objects.push(`Deformer: ${cluster}, "SubDeformer::", "Cluster" {
		${list("Indexes", bound)}
		${list(
			"Weights",
			bound.map(() => 1),
		)}
	}`)
			links.push(`"OO",${cluster},${skin}`, `"OO",${200 + bone},${cluster}`)
		}
	})
	return `; FBX 7.4.0 project file
GlobalSettings:  {
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",1
	}
}
Objects:  {
	Model: 100, "Model::Armature", "Null" {
	}
	${objects.join("\n\t")}
}
Connections:  {
	${links.map((link) => `C: ${link}`).join("\n\t")}
}
`
}
