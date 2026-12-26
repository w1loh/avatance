import type { LookMaterial } from "~~/shared/types"
import type { Frame as Actors } from "./clip"
import { chain, depthOf, orthographic, perspective, translation, turn, type Vec } from "./matrix"
import type { MeshSpan, Model } from "./mesh"
import { restPose } from "./motions"
import { programs, type Program } from "./shaders"

export type Look = Omit<LookMaterial, "name">
export type ViewMode = "color" | "wire"
export type Projection = "iso" | "persp"

const FOV = 0.7
const REACH = 1.6
export const RIGHT_ANGLE = Math.PI / 2
const GRAY: Look = { color: [0.8, 0.8, 0.79, 1], alpha: false, cutoff: 0.5, texture: null }

interface Surface {
	name: string
	mesh: number
	points: Uint32Array
	buffer: WebGLBuffer
	vao: WebGLVertexArrayObject
	count: number
	center: Vec
	look: Look | null
}

interface Wire {
	vao: WebGLVertexArrayObject
	points: WebGLBuffer
	lines: WebGLBuffer
	triangles: WebGLBuffer
	corners: Vec[]
}

interface Frame {
	gl: WebGL2RenderingContext
	view: Float32Array
	projection: Float32Array
}

function begin({ gl, view, projection }: Frame, { program, at }: Program) {
	gl.useProgram(program)
	gl.uniformMatrix4fv(at("view"), false, view)
	gl.uniformMatrix4fv(at("projection"), false, projection)
	gl.uniform1i(at("bones"), 1)
}

function drawSurfaces(frame: Frame, { at }: Program, surfaces: Surface[], textures: (WebGLTexture | null)[]) {
	const { gl, view } = frame
	gl.uniform1i(at("image"), 0)
	gl.activeTexture(gl.TEXTURE0)
	const draw = (surface: Surface) => {
		const look = surface.look ?? GRAY
		const texture = look.texture === null ? null : (textures[look.texture] ?? null)
		gl.bindTexture(gl.TEXTURE_2D, texture)
		gl.uniform1i(at("textured"), texture ? 1 : 0)
		gl.uniform1i(at("known"), surface.look ? 1 : 0)
		gl.uniform1i(at("alpha"), look.alpha ? 1 : 0)
		gl.uniform1f(at("cutoff"), look.cutoff)
		gl.uniform4fv(at("tint"), look.color)
		gl.bindVertexArray(surface.vao)
		gl.drawArrays(gl.TRIANGLES, 0, surface.count)
	}
	const blended = surfaces.filter((s) => s.look?.alpha)
	gl.uniform1f(at("phase"), 0)
	for (const surface of surfaces) if (!surface.look?.alpha) draw(surface)
	for (const surface of blended) draw(surface)

	blended.sort((a, b) => depthOf(view, b.center) - depthOf(view, a.center))
	gl.enable(gl.BLEND)
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	gl.depthMask(false)
	gl.enable(gl.CULL_FACE)
	gl.uniform1f(at("phase"), 1)
	for (const surface of blended)
		for (const face of [gl.FRONT, gl.BACK]) {
			gl.cullFace(face)
			draw(surface)
		}
	gl.depthMask(true)
	gl.disable(gl.CULL_FACE)
	gl.disable(gl.BLEND)
}

function drawWires(frame: Frame, { at }: Program, wire: Wire, meshes: MeshSpan[], ink: Vec) {
	const { gl, view } = frame
	const depths = wire.corners.map((corner) => depthOf(view, corner))
	gl.uniform2f(at("range"), Math.min(...depths), Math.max(...depths))
	gl.uniform3fv(at("ink"), ink)
	gl.bindVertexArray(wire.vao)
	gl.colorMask(false, false, false, false)
	gl.enable(gl.POLYGON_OFFSET_FILL)
	gl.polygonOffset(1, 1)
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wire.triangles)
	for (const {
		triangles: [start, count],
	} of meshes)
		gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * 4)
	gl.disable(gl.POLYGON_OFFSET_FILL)
	gl.colorMask(true, true, true, true)
	gl.enable(gl.BLEND)
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wire.lines)
	for (const {
		lines: [start, count],
	} of meshes)
		gl.drawElements(gl.LINES, count, gl.UNSIGNED_INT, start * 4)
	gl.disable(gl.BLEND)
}

const gather = <T extends Float32Array | Uint16Array | Uint8Array>(from: T, points: Uint32Array, size: number) => {
	const out = new (from.constructor as new (length: number) => T)(points.length * size)
	points.forEach((point, i) => {
		for (let k = 0; k < size; k++) out[i * size + k] = from[point * size + k]!
	})
	return out
}

function upload(gl: WebGL2RenderingContext, model: Model) {
	const buffers: WebGLBuffer[] = []
	const vaos: WebGLVertexArrayObject[] = []
	const buffer = (target: number, data: ArrayBufferView) => {
		const b = gl.createBuffer()
		gl.bindBuffer(target, b)
		gl.bufferData(target, data, gl.STATIC_DRAW)
		buffers.push(b)
		return b
	}
	const array = () => {
		const vao = gl.createVertexArray()
		vaos.push(vao)
		gl.bindVertexArray(vao)
		return vao
	}
	const attribute = (index: number, data: Float32Array, size: number) => {
		const held = buffer(gl.ARRAY_BUFFER, data)
		gl.enableVertexAttribArray(index)
		gl.vertexAttribPointer(index, size, gl.FLOAT, false, 0, 0)
		return held
	}
	const influence = (joints: Uint16Array, weights: Uint8Array) => {
		buffer(gl.ARRAY_BUFFER, joints)
		gl.enableVertexAttribArray(1)
		gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_SHORT, 0, 0)
		buffer(gl.ARRAY_BUFFER, weights)
		gl.enableVertexAttribArray(2)
		gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0)
	}

	const vao = array()
	const points = attribute(0, model.positions, 3)
	influence(model.joints, model.weights)
	const wire: Wire = {
		vao,
		points,
		lines: buffer(gl.ELEMENT_ARRAY_BUFFER, model.lines),
		triangles: buffer(gl.ELEMENT_ARRAY_BUFFER, model.triangles),
		corners: [0, 1, 2, 3, 4, 5, 6, 7].map(
			(i) => [0, 1, 2].map((a) => ((i >> a) & 1 ? model.max : model.min)[a]!) as Vec,
		),
	}
	const surfaces = model.parts.map((part): Surface => {
		const { name, mesh, points, uvs } = part
		const vao = array()
		const positions = gather(model.positions, points, 3)
		const buffer = attribute(0, positions, 3)
		influence(gather(model.joints, points, 4), gather(model.weights, points, 4))
		attribute(3, uvs, 2)
		const count = points.length
		const center: Vec = [0, 0, 0]
		for (let i = 0; i < positions.length; i++) center[i % 3]! += positions[i]! / Math.max(count, 1)
		return { name, mesh, points, buffer, vao, count, center, look: null }
	})
	gl.bindVertexArray(null)
	return { wire, surfaces, buffers, vaos }
}

function boneTexture(gl: WebGL2RenderingContext, count: number) {
	const texture = gl.createTexture()
	gl.activeTexture(gl.TEXTURE1)
	gl.bindTexture(gl.TEXTURE_2D, texture)
	gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 4, count)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
	return {
		texture,
		set(matrices: Float32Array) {
			gl.activeTexture(gl.TEXTURE1)
			gl.bindTexture(gl.TEXTURE_2D, texture)
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, count, gl.RGBA, gl.FLOAT, matrices)
			gl.activeTexture(gl.TEXTURE0)
		},
	}
}

function morpher(gl: WebGL2RenderingContext, model: Model, wire: Wire, surfaces: Surface[]) {
	const current = Float32Array.from(model.positions)
	const applied = model.meshes.map(() => "")
	return (index: number, weights: number[]) => {
		const { points, shapes } = model.meshes[index]!
		const used = weights.flatMap((weight, i) => (weight && shapes[i] ? [[i, weight / 100] as const] : []))
		const key = used.join(";")
		if (applied[index] === key) return
		applied[index] = key
		const [start, end] = [points[0] * 3, (points[0] + points[1]) * 3]
		current.set(model.positions.subarray(start, end), start)
		for (const [i, amount] of used) {
			const { points: moved, deltas } = shapes[i]!
			for (let k = 0; k < deltas.length; k++) {
				const at = moved[Math.floor(k / 3)]! * 3 + (k % 3)
				if (at < end) current[at]! += deltas[k]! * amount
			}
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, wire.points)
		gl.bufferSubData(gl.ARRAY_BUFFER, start * 4, current, start, end - start)
		for (const surface of surfaces) {
			if (surface.mesh !== index) continue
			gl.bindBuffer(gl.ARRAY_BUFFER, surface.buffer)
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, gather(current, surface.points, 3))
		}
	}
}

export function viewer(canvas: HTMLCanvasElement, model: Model) {
	const gl = canvas.getContext("webgl2", { antialias: true })
	if (!gl) throw new Error("WebGL2 を利用できません")
	const { line, surface } = programs(gl)
	const { wire, surfaces, buffers, vaos } = upload(gl, model)
	const textures: (WebGLTexture | null)[] = []
	const bones = boneTexture(gl, model.bones.length)
	bones.set(restPose(model.bones.length))
	const morph = morpher(gl, model, wire, surfaces)
	let shown = model.meshes.map(() => true)
	const center = model.min.map((v, i) => (v + model.max[i]!) / 2) as Vec
	const radius = Math.max(Math.hypot(...model.max.map((v, i) => v - model.min[i]!)) / 2, 1e-6)
	const camera = { yaw: 0, pitch: 0.12, distance: radius / Math.sin(FOV / 2), target: [0, 0, 0] as Vec }
	let ink: Vec = [0, 0, 0]
	let mode: ViewMode = "color"
	let projection: Projection = "iso"

	const draw = () => {
		const { width, height } = canvas
		const { yaw, pitch, distance } = camera
		gl.viewport(0, 0, width, height)
		gl.clearColor(0, 0, 0, 0)
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
		gl.enable(gl.DEPTH_TEST)
		gl.depthFunc(gl.LEQUAL)
		const [x, y, z] = camera.target
		const view = new Float32Array(
			chain(
				translation([0, 0, -distance]),
				turn(pitch, 1, 2),
				turn(yaw, 2, 0),
				translation([center[0] + x, center[1] + y, center[2] + z], -1),
			),
		)
		const depth = depthOf(view, center)
		const frame: Frame = {
			gl,
			view,
			projection:
				projection === "iso"
					? orthographic(
							distance * Math.tan(FOV / 2),
							width / height,
							depth - radius * REACH,
							depth + radius * REACH,
						)
					: perspective(
							FOV,
							width / height,
							Math.max(depth - radius * REACH, radius * 0.01),
							depth + radius * REACH,
						),
		}
		if (mode === "wire") {
			begin(frame, line)
			drawWires(
				frame,
				line,
				wire,
				model.meshes.filter((_, i) => shown[i]),
				ink,
			)
		} else {
			begin(frame, surface)
			drawSurfaces(
				frame,
				surface,
				surfaces.filter((s) => shown[s.mesh]),
				textures,
			)
		}
		gl.bindVertexArray(null)
	}

	return {
		camera,
		draw,
		pan(dx: number, dy: number) {
			const scale = (2 * camera.distance * Math.tan(FOV / 2)) / Math.max(canvas.clientHeight, 1)
			const r = chain(turn(camera.pitch, 1, 2), turn(camera.yaw, 2, 0))
			for (let i = 0; i < 3; i++) camera.target[i]! += (-r[i * 4]! * dx + r[i * 4 + 1]! * dy) * scale
		},
		setInk(rgb: Vec) {
			ink = rgb
		},
		setMode(next: ViewMode) {
			mode = next
		},
		setProjection(next: Projection) {
			projection = next
		},
		setBones: bones.set,
		setFrame(frame: Actors) {
			shown = frame.shown
			frame.weights.forEach((weights, i) => morph(i, weights))
		},
		setLooks(looks: Map<string, Look>) {
			for (const s of surfaces) s.look = looks.get(s.name) ?? null
		},
		setTexture(index: number, image: ImageBitmap) {
			const texture = gl.createTexture()
			gl.activeTexture(gl.TEXTURE0)
			gl.bindTexture(gl.TEXTURE_2D, texture)
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
			gl.generateMipmap(gl.TEXTURE_2D)
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
			image.close()
			textures[index] = texture
		},
		dispose() {
			for (const b of buffers) gl.deleteBuffer(b)
			for (const v of vaos) gl.deleteVertexArray(v)
			for (const t of textures) if (t) gl.deleteTexture(t)
			gl.deleteTexture(bones.texture)
			gl.deleteProgram(line.program)
			gl.deleteProgram(surface.program)
			gl.getExtension("WEBGL_lose_context")?.loseContext()
		},
	}
}

export type Viewer = ReturnType<typeof viewer>
