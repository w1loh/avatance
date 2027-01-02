import type { Frame } from "./clip"
import { begin, drawSurfaces, drawWires, type DrawFrame, type Drawn } from "./drawing"
import { boneTexture, morpher, upload } from "./gpu-model"
import type { Look } from "./looks"
import { chain, depthOf, orthographic, perspective, restPose, translation, turn, type Vec } from "./matrix"
import type { Model } from "./mesh"
import { programs, type Program } from "./shaders"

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
	corners: Vec[]
}

const reachOf = (models: Model[]): Extent => {
	const min = [0, 1, 2].map((axis) => Math.min(...models.map((m) => m.min[axis]!)))
	const max = [0, 1, 2].map((axis) => Math.max(...models.map((m) => m.max[axis]!)))
	return {
		center: min.map((v, i) => (v + max[i]!) / 2) as Vec,
		radius: Math.max(Math.hypot(...max.map((v, i) => v - min[i]!)) / 2, 1e-6),
		corners: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((a) => ((i >> a) & 1 ? max : min)[a]!) as Vec),
	}
}

function framing(
	{ yaw, pitch, distance, target }: Camera,
	pivot: Vec,
	extent: Extent,
	projection: Projection,
	aspect: number,
) {
	const center = pivot.map((v, i) => v + target[i]!) as Vec
	const view = new Float32Array(
		chain(translation([0, 0, -distance]), turn(pitch, 1, 2), turn(yaw, 2, 0), translation(center, -1)),
	)
	const depth = depthOf(view, extent.center)
	const depths = extent.corners.map((corner) => depthOf(view, corner))
	const [near, far] = [depth - extent.radius * REACH, depth + extent.radius * REACH]
	return {
		view,
		depths: [Math.min(...depths), Math.max(...depths)] as [number, number],
		projection:
			projection === "iso"
				? orthographic(distance * Math.tan(FOV / 2), aspect, near, far)
				: perspective(FOV, aspect, Math.max(near, extent.radius * 0.01), far),
	}
}

function layerOf(gl: WebGL2RenderingContext, model: Model) {
	const { wire, surfaces, buffers, vaos } = upload(gl, model)
	const textures: (WebGLTexture | null)[] = []
	const bones = boneTexture(gl, model.bones.length)
	bones.set(restPose(model.bones.length))
	const morph = morpher(gl, model, wire, surfaces)
	let shown = model.meshes.map(() => true)
	return {
		model,
		drawWires(frame: DrawFrame, line: Program, ink: Vec) {
			bones.use()
			drawWires(
				frame,
				line,
				wire,
				model.meshes.filter((_, i) => shown[i]),
				ink,
			)
		},
		visible: (): Drawn[] =>
			surfaces.filter((s) => shown[s.mesh]).map((surface) => ({ surface, textures, bind: bones.use })),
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
			if (textures[index]) gl.deleteTexture(textures[index])
			textures[index] = texture
		},
		release() {
			for (const b of buffers) gl.deleteBuffer(b)
			for (const v of vaos) gl.deleteVertexArray(v)
			for (const t of textures) if (t) gl.deleteTexture(t)
			gl.deleteTexture(bones.texture)
		},
	}
}

export type Layer = ReturnType<typeof layerOf>

export interface View {
	yaw: number
	pitch: number
	closeness?: number
}
export interface Closeup extends View {
	center: Vec
	half: number
}
const ANGLED: View = { yaw: -0.5, pitch: 0.3 }

export function viewer(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { antialias: true })
	if (!gl) throw new Error("WebGL2 を利用できません")
	const { line, surface } = programs(gl)
	const layers: Layer[] = []
	const camera: Camera = { ...ANGLED, distance: 1, target: [0, 0, 0] }
	let pivot: Vec = [0, 0, 0]
	let extent: Extent = { center: [0, 0, 0], radius: 1, corners: [[0, 0, 0]] }
	let ink: Vec = [0, 0, 0]
	let mode: ViewMode = "color"
	let projection: Projection = "iso"

	const measure = () => {
		if (layers.length) extent = reachOf(layers.map(({ model }) => model))
	}
	const draw = () => {
		const { width, height } = canvas
		gl.viewport(0, 0, width, height)
		gl.clearColor(0, 0, 0, 0)
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
		gl.enable(gl.DEPTH_TEST)
		gl.depthFunc(gl.LEQUAL)
		const frame = { gl, ...framing(camera, pivot, extent, projection, width / height) }
		if (mode === "wire") {
			begin(frame, line)
			for (const layer of layers) layer.drawWires(frame, line, ink)
		} else {
			begin(frame, surface)
			drawSurfaces(
				frame,
				surface,
				layers.flatMap((layer) => layer.visible()),
			)
		}
		gl.bindVertexArray(null)
	}

	return {
		camera,
		draw,
		add(model: Model): Layer {
			const layer = layerOf(gl, model)
			layers.push(layer)
			measure()
			return layer
		},
		remove(layer: Layer) {
			const at = layers.indexOf(layer)
			if (at < 0) return
			layers.splice(at, 1)
			layer.release()
			measure()
		},
		focus({ model }: Layer, { closeness = 1, yaw, pitch }: View = ANGLED) {
			const { center, radius } = reachOf([model])
			pivot = center
			Object.assign(camera, { yaw, pitch, distance: radius / Math.sin(FOV / 2) / closeness, target: [0, 0, 0] })
		},
		drawCloseup({ center, half, yaw, pitch }: Closeup) {
			const kept = { camera: { ...camera }, projection, mode }
			const target = center.map((v, i) => v - pivot[i]!) as Vec
			Object.assign(camera, { yaw, pitch, target, distance: half / Math.tan(FOV / 2) })
			projection = "iso"
			mode = "color"
			draw()
			Object.assign(camera, kept.camera)
			projection = kept.projection
			mode = kept.mode
		},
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
		dispose() {
			for (const layer of layers.splice(0)) layer.release()
			gl.deleteProgram(line.program)
			gl.deleteProgram(surface.program)
			gl.getExtension("WEBGL_lose_context")?.loseContext()
		},
	}
}

export type Viewer = ReturnType<typeof viewer>
