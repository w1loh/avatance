import type { Frame } from "./clip"
import { begin, drawSurfaces, drawWires } from "./drawing"
import { boneTexture, morpher, upload } from "./gpu-model"
import type { Look } from "./looks"
import { chain, depthOf, orthographic, perspective, restPose, translation, turn, type Vec } from "./matrix"
import type { Model } from "./mesh"
import { programs } from "./shaders"

export type ViewMode = "color" | "wire"
export type Projection = "iso" | "persp"

const FOV = 0.7
const REACH = 1.6
export const RIGHT_ANGLE = Math.PI / 2

interface Camera {
	yaw: number
	pitch: number
	distance: number
	target: Vec
}

interface Extent {
	center: Vec
	radius: number
}

const reachOf = ({ min, max }: Model): Extent => ({
	center: min.map((v, i) => (v + max[i]!) / 2) as Vec,
	radius: Math.max(Math.hypot(...max.map((v, i) => v - min[i]!)) / 2, 1e-6),
})

function framing({ yaw, pitch, distance, target }: Camera, extent: Extent, projection: Projection, aspect: number) {
	const center = extent.center.map((v, i) => v + target[i]!) as Vec
	const view = new Float32Array(
		chain(translation([0, 0, -distance]), turn(pitch, 1, 2), turn(yaw, 2, 0), translation(center, -1)),
	)
	const depth = depthOf(view, extent.center)
	const [near, far] = [depth - extent.radius * REACH, depth + extent.radius * REACH]
	return {
		view,
		projection:
			projection === "iso"
				? orthographic(distance * Math.tan(FOV / 2), aspect, near, far)
				: perspective(FOV, aspect, Math.max(near, extent.radius * 0.01), far),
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
	const { center, radius } = reachOf(model)
	const camera: Camera = { yaw: 0, pitch: 0.12, distance: radius / Math.sin(FOV / 2), target: [0, 0, 0] }
	let ink: Vec = [0, 0, 0]
	let mode: ViewMode = "color"
	let projection: Projection = "iso"

	const draw = () => {
		const { width, height } = canvas
		gl.viewport(0, 0, width, height)
		gl.clearColor(0, 0, 0, 0)
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
		gl.enable(gl.DEPTH_TEST)
		gl.depthFunc(gl.LEQUAL)
		const frame = { gl, ...framing(camera, { center, radius }, projection, width / height) }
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
		setFrame(frame: Frame) {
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
