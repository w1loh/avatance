const vertices = []
const faces = []

function tube(a, b, ra, rb, segments = 16, rings = 6, caps = true) {
	const axis = b.map((v, i) => v - a[i])
	const length = Math.hypot(...axis)
	const w = axis.map((v) => v / length)
	const helper = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
	const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
	const norm = (p) => p.map((v) => v / Math.hypot(...p))
	const u = norm(cross(w, helper))
	const v = cross(w, u)
	const base = vertices.length / 3
	for (let r = 0; r <= rings; r++) {
		const t = r / rings
		const radius = ra + (rb - ra) * t
		for (let s = 0; s < segments; s++) {
			const angle = (s / segments) * Math.PI * 2
			const [c, n] = [Math.cos(angle) * radius, Math.sin(angle) * radius]
			vertices.push(...a.map((p, i) => p + axis[i] * t + u[i] * c + v[i] * n))
		}
	}
	for (let r = 0; r < rings; r++)
		for (let s = 0; s < segments; s++) {
			const i = base + r * segments
			const next = (s + 1) % segments
			faces.push([i + s, i + next, i + segments + next, i + segments + s])
		}
	if (caps) {
		faces.push([...Array(segments).keys()].map((s) => base + s).reverse())
		faces.push([...Array(segments).keys()].map((s) => base + rings * segments + s))
	}
}

function ball([x, y, z], radius, segments = 20, rings = 12) {
	const base = vertices.length / 3
	vertices.push(x, y + radius, z)
	for (let r = 1; r < rings; r++) {
		const phi = (r / rings) * Math.PI
		for (let s = 0; s < segments; s++) {
			const theta = (s / segments) * Math.PI * 2
			vertices.push(
				x + Math.sin(phi) * Math.cos(theta) * radius,
				y + Math.cos(phi) * radius,
				z + Math.sin(phi) * Math.sin(theta) * radius,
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
}

ball([0, 146, 0], 11)
tube([0, 128, 0], [0, 134, 0], 4, 4, 12, 2)
tube([0, 92, 0], [0, 128, 0], 12, 15, 20, 8)
tube([0, 70, 0], [0, 94, 0], 26, 12, 24, 5, false)
for (const side of [-1, 1]) {
	ball([side * 17, 126, 0], 4.5, 12, 8)
	tube([side * 18, 126, 0], [side * 46, 126, 0], 4, 3.4, 12, 6)
	tube([side * 46, 126, 0], [side * 70, 126, 0], 3.4, 2.6, 12, 6)
	ball([side * 74, 126, 0], 3.6, 12, 8)
	tube([side * 8, 50, 0], [side * 8, 90, 0], 4.6, 6.4, 14, 6)
	tube([side * 8, 6, 0], [side * 8, 50, 0], 3.4, 4.6, 14, 6)
	tube([side * 8, 0, -2], [side * 8, 0, 12], 4, 3.4, 12, 3)
}

const indices = faces.flatMap((face) => face.map((v, i) => (i === face.length - 1 ? ~v : v)))
const round = (v) => Math.round(v * 1000) / 1000

export const figure = `; FBX 7.4.0 project file
GlobalSettings:  {
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",1
	}
}
Objects:  {
	Geometry: 10, "Geometry::Figure", "Mesh" {
		Vertices: *${vertices.length} {
			a: ${vertices.map(round).join(",")}
		}
		PolygonVertexIndex: *${indices.length} {
			a: ${indices.join(",")}
		}
	}
	Model: 20, "Model::Figure", "Mesh" {
	}
	Material: 30, "Material::Main", "" {
	}
}
Connections:  {
	C: "OO",10,20
	C: "OO",20,0
	C: "OO",30,20
}
`

export const material = (r, g, b) => `%YAML 1.1
--- !u!21 &2100000
Material:
  m_Name: Main
  m_SavedProperties:
    m_Floats:
    - _Cutoff: 0.5
    m_Colors:
    - _Color: {r: ${r}, g: ${g}, b: ${b}, a: 1}
`
