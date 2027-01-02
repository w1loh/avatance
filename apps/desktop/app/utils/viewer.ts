import type { Frame } from "./clip"
import { begin, drawSurfaces, drawWires, type DrawFrame, type Drawn } from "./drawing"
import { boneTexture, mipmapped, morpher, upload } from "./gpu-model"
import type { Look } from "./looks"
import { restPose, type Vec } from "./matrix"
import type { Model } from "./mesh"
import { FOV, framing, pan, reachOf, type Camera, type Extent, type Projection } from "./orbit-camera"
import { contextOf, programs, type Program } from "./shaders"

export type ViewMode = "color" | "wire"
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
			if (textures[index]) gl.deleteTexture(textures[index])
			textures[index] = mipmapped(gl, image)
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
	const gl = contextOf(canvas)
	const { line, surface } = programs(gl)
	const layers: Layer[] = []
	const camera: Camera = { ...ANGLED, distance: 1, target: [0, 0, 0] }
	let pivot: Vec = [0, 0, 0]
	let extent: Extent = { center: [0, 0, 0], radius: 1, corners: [[0, 0, 0]] }
	let ink: Vec = [0, 0, 0]
	let mode: ViewMode = "color"
	let projection: Projection = "iso"
	let lens = FOV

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
		const frame = { gl, ...framing(camera, pivot, extent, projection, width / height, lens) }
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
		pan: (dx: number, dy: number) => pan(camera, canvas, dx, dy),
		setInk(rgb: Vec) {
			ink = rgb
		},
		setMode(next: ViewMode) {
			mode = next
		},
		setProjection(next: Projection) {
			projection = next
		},
		setLens(next: number) {
			lens = next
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
