import type { Surface, Wire } from "./gpu-model"
import type { Look } from "./looks"
import { depthOf, type Vec } from "./matrix"
import type { MeshSpan } from "./mesh"
import type { Program } from "./shaders"

const GRAY: Look = { color: [0.8, 0.8, 0.79, 1], alpha: false, cutoff: 0.5, texture: null }

export interface DrawFrame {
	gl: WebGL2RenderingContext
	view: Float32Array
	projection: Float32Array
	depths: [near: number, far: number]
}

export function begin({ gl, view, projection }: DrawFrame, { program, at }: Program) {
	gl.useProgram(program)
	gl.uniformMatrix4fv(at("view"), false, view)
	gl.uniformMatrix4fv(at("projection"), false, projection)
	gl.uniform1i(at("bones"), 1)
}

export interface Drawn {
	surface: Surface
	textures: (WebGLTexture | null)[]
	bind: () => void
}

export function drawSurfaces(frame: DrawFrame, { at }: Program, drawn: Drawn[]) {
	const { gl, view } = frame
	gl.uniform1i(at("image"), 0)
	gl.activeTexture(gl.TEXTURE0)
	let bound: Drawn["bind"] | undefined
	const draw = ({ surface, textures, bind }: Drawn) => {
		if (bound !== bind) bind()
		bound = bind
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
	const blended = drawn.filter(({ surface }) => surface.look?.alpha)
	gl.uniform1f(at("phase"), 0)
	for (const one of drawn) if (!one.surface.look?.alpha) draw(one)
	for (const one of blended) draw(one)

	blended.sort((a, b) => depthOf(view, b.surface.center) - depthOf(view, a.surface.center))
	gl.enable(gl.BLEND)
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	gl.depthMask(false)
	gl.enable(gl.CULL_FACE)
	gl.uniform1f(at("phase"), 1)
	for (const one of blended)
		for (const face of [gl.FRONT, gl.BACK]) {
			gl.cullFace(face)
			draw(one)
		}
	gl.depthMask(true)
	gl.disable(gl.CULL_FACE)
	gl.disable(gl.BLEND)
}

export function drawWires(frame: DrawFrame, { at }: Program, wire: Wire, meshes: MeshSpan[], ink: Vec) {
	const { gl, depths } = frame
	gl.uniform2f(at("range"), ...depths)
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
