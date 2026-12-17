import type { LookMaterial } from "~~/shared/types"
import type { Model } from "./fbx"
import { chain, depthOf, orthographic, perspective, translation, turn, type Vec } from "./matrix"
import { programs, type Program } from "./shaders"

export type Look = Omit<LookMaterial, "name">
export type ViewMode = "color" | "wire"
export type Projection = "iso" | "persp"

const FOV = 0.7
export const RIGHT_ANGLE = Math.PI / 2
const GRAY: Look = { color: [0.8, 0.8, 0.79, 1], alpha: false, cutoff: 0.5, texture: null }

interface Surface {
	name: string
	vao: WebGLVertexArrayObject
	count: number
	center: Vec
	look: Look | null
}

interface Wire {
	vao: WebGLVertexArrayObject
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

function drawWires(frame: Frame, { at }: Program, wire: Wire, model: Model, ink: Vec) {
	const { gl, view } = frame
	const depths = wire.corners.map((corner) => depthOf(view, corner))
	gl.uniform2f(at("range"), Math.min(...depths), Math.max(...depths))
	gl.uniform3fv(at("ink"), ink)
	gl.bindVertexArray(wire.vao)
	gl.colorMask(false, false, false, false)
	gl.enable(gl.POLYGON_OFFSET_FILL)
	gl.polygonOffset(1, 1)
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wire.triangles)
	gl.drawElements(gl.TRIANGLES, model.triangles.length, gl.UNSIGNED_INT, 0)
	gl.disable(gl.POLYGON_OFFSET_FILL)
	gl.colorMask(true, true, true, true)
	gl.enable(gl.BLEND)
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wire.lines)
	gl.drawElements(gl.LINES, model.lines.length, gl.UNSIGNED_INT, 0)
	gl.disable(gl.BLEND)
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
		buffer(gl.ARRAY_BUFFER, data)
		gl.enableVertexAttribArray(index)
		gl.vertexAttribPointer(index, size, gl.FLOAT, false, 0, 0)
	}

	const vao = array()
	attribute(0, model.positions, 3)
	const wire: Wire = {
		vao,
		lines: buffer(gl.ELEMENT_ARRAY_BUFFER, model.lines),
		triangles: buffer(gl.ELEMENT_ARRAY_BUFFER, model.triangles),
		corners: [0, 1, 2, 3, 4, 5, 6, 7].map(
			(i) => [0, 1, 2].map((a) => ((i >> a) & 1 ? model.max : model.min)[a]!) as Vec,
		),
	}
	const surfaces = model.parts.map((part): Surface => {
		const vao = array()
		attribute(0, part.positions, 3)
		attribute(1, part.uvs, 2)
		const count = part.positions.length / 3
		const center: Vec = [0, 0, 0]
		for (let i = 0; i < part.positions.length; i++) center[i % 3]! += part.positions[i]! / Math.max(count, 1)
		return { name: part.name, vao, count, center, look: null }
	})
	gl.bindVertexArray(null)
	return { wire, surfaces, buffers, vaos }
}

export function viewer(canvas: HTMLCanvasElement, model: Model) {
	const gl = canvas.getContext("webgl2", { antialias: true })
	if (!gl) throw new Error("WebGL2 を利用できません")
	const { line, surface } = programs(gl)
	const { wire, surfaces, buffers, vaos } = upload(gl, model)
	const textures: (WebGLTexture | null)[] = []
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
					? orthographic(distance * Math.tan(FOV / 2), width / height, depth - radius, depth + radius)
					: perspective(FOV, width / height, Math.max(depth - radius, radius * 0.01), depth + radius),
		}
		if (mode === "wire") {
			begin(frame, line)
			drawWires(frame, line, wire, model, ink)
		} else {
			begin(frame, surface)
			drawSurfaces(frame, surface, surfaces, textures)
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
		setLooks(looks: Map<string, Look>) {
			for (const s of surfaces) s.look = looks.get(s.name) ?? null
		},
		setTexture(index: number, image: ImageBitmap) {
			const texture = gl.createTexture()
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
			gl.deleteProgram(line.program)
			gl.deleteProgram(surface.program)
			gl.getExtension("WEBGL_lose_context")?.loseContext()
		},
	}
}

export type Viewer = ReturnType<typeof viewer>
