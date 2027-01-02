import { mipmapped } from "./gpu-model"
import { depthOf, orthographic, perspective, type Vec } from "./matrix"
import { centerOf, FOV, pan, reachOf, viewOf, withLens, type Camera, type Projection } from "./orbit-camera"
import { compile, contextOf } from "./shaders"
import type { World, WorldDraw } from "./world"
import type { Outlook } from "./world-outlook"

const SKY = [0.62, 0.76, 0.9] as const
const WALL = [0.8, 0.8, 0.79, 1]
const PLAIN = [1, 1, 0, 0]
const SIDEWAYS = Math.atan2(0.6, 0.8)
const PITCH = Math.atan(0.8)
const NEAR = { share: 0.02, least: 0.05 }
const PLACE = 2

const VERTEX = `#version 300 es
uniform mat4 view;
uniform mat4 projection;
uniform vec4 tile;
in vec3 position;
in vec2 uv;
in mat4 place;
out vec3 world;
out vec3 seen;
out vec2 coord;
void main() {
	vec4 p = place * vec4(position, 1.0);
	vec4 v = view * p;
	world = p.xyz;
	seen = v.xyz;
	coord = uv * tile.xy + tile.zw;
	gl_Position = projection * v;
}`

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform bool textured;
uniform bool cutout;
uniform bool clear;
uniform float cutoff;
uniform float top;
uniform vec4 tint;
in vec3 world;
in vec3 seen;
in vec2 coord;
out vec4 result;
void main() {
	if (world.y > top) discard;
	vec4 p = textured ? texture(image, coord) : vec4(1.0);
	vec4 c = vec4(p.rgb / max(p.a, 1e-4), p.a) * tint;
	if (cutout && c.a < cutoff) discard;
	vec3 n = normalize(cross(dFdx(world), dFdy(world)));
	if (dot(normalize(cross(dFdx(seen), dFdy(seen))), seen) > 0.0) n = -n;
	float light = 0.68 + 0.24 * n.y + 0.18 * abs(dot(n, normalize(vec3(0.5, 0.2, 0.8))));
	float a = clear ? clamp(c.a, 0.0, 1.0) : 1.0;
	result = vec4(min(c.rgb * light, 1.0) * a, a);
}`

interface Shown {
	draw: WorldDraw
	vao: WebGLVertexArrayObject
}

function uploadWorld(gl: WebGL2RenderingContext, { geometries, draws }: World) {
	const buffers: WebGLBuffer[] = []
	const buffer = (data: Float32Array) => {
		const made = gl.createBuffer()
		gl.bindBuffer(gl.ARRAY_BUFFER, made)
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
		buffers.push(made)
		return made
	}
	const attribute = (index: number, size: number, stride = 0, offset = 0, divisor = 0) => {
		gl.enableVertexAttribArray(index)
		gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset)
		gl.vertexAttribDivisor(index, divisor)
	}
	const held = geometries.map(({ positions, uvs }) => [buffer(positions), buffer(uvs)] as const)
	const shown = draws.map((draw): Shown => {
		const vao = gl.createVertexArray()
		gl.bindVertexArray(vao)
		const [positions, uvs] = held[draw.geometry]!
		gl.bindBuffer(gl.ARRAY_BUFFER, positions)
		attribute(0, 3)
		gl.bindBuffer(gl.ARRAY_BUFFER, uvs)
		attribute(1, 2)
		buffer(draw.places)
		for (let column = 0; column < 4; column++) attribute(PLACE + column, 4, 64, column * 16, 1)
		return { draw, vao }
	})
	gl.bindVertexArray(null)
	return { buffers, shown }
}

const facing = ({ ahead: [x, , z], room }: Outlook): Camera => ({
	yaw: (Math.hypot(x, z) > 1e-3 ? Math.atan2(x, -z) : 0) + SIDEWAYS,
	pitch: PITCH,
	distance: room / Math.tan(FOV / 2),
	target: [0, 0, 0],
})

export function worldViewer(canvas: HTMLCanvasElement) {
	const gl = contextOf(canvas)
	const { program, at } = compile(gl, VERTEX, FRAGMENT, ["position", "uv", "place"])
	const textures: (WebGLTexture | null)[] = []
	const camera: Camera = { yaw: 0, pitch: PITCH, distance: 1, target: [0, 0, 0] }
	let pivot: Vec = [0, 0, 0]
	let reach = reachOf([{ min: [0, 0, 0], max: [1, 1, 1] }])
	let buffers: WebGLBuffer[] = []
	let solid: Shown[] = []
	let clear: Shown[] = []
	let projection: Projection = "persp"
	let lens = FOV
	let cut: number | null = null
	let sky = true

	function show(world: World) {
		const uploaded = uploadWorld(gl, world)
		buffers = uploaded.buffers
		solid = uploaded.shown.filter(({ draw }) => !draw.look?.clear)
		clear = uploaded.shown.filter(({ draw }) => draw.look?.clear)
		reach = reachOf([world])
		pivot = world.outlook.eye
		Object.assign(camera, facing(world.outlook))
	}
	function project(view: Float32Array, distance: number, aspect: number) {
		const depth = depthOf(view, reach.center)
		if (projection === "iso")
			return orthographic(distance * Math.tan(FOV / 2), aspect, depth - reach.radius, depth + reach.radius)
		const near = Math.max(distance * NEAR.share, NEAR.least)
		return perspective(lens, aspect, near, Math.max(depth + reach.radius, near * 2))
	}
	function paint({ draw: { look, start, count, places }, vao }: Shown) {
		const texture = look?.texture == null ? null : (textures[look.texture] ?? null)
		gl.bindTexture(gl.TEXTURE_2D, texture)
		gl.uniform1i(at("textured"), texture ? 1 : 0)
		gl.uniform1i(at("cutout"), look?.alpha && !look.clear ? 1 : 0)
		gl.uniform1i(at("clear"), look?.clear ? 1 : 0)
		gl.uniform1f(at("cutoff"), look?.cutoff ?? 0.5)
		gl.uniform4fv(at("tint"), look?.color ?? WALL)
		gl.uniform4fv(at("tile"), look?.tile ?? PLAIN)
		gl.bindVertexArray(vao)
		gl.drawArraysInstanced(gl.TRIANGLES, start, count, places.length / 16)
	}
	function draw() {
		const { width, height } = canvas
		gl.viewport(0, 0, width, height)
		const [r, g, b] = sky ? SKY : [0, 0, 0]
		gl.clearColor(r!, g!, b!, sky ? 1 : 0)
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
		gl.enable(gl.DEPTH_TEST)
		gl.useProgram(program)
		const seen = withLens(camera, projection, lens)
		const view = viewOf(seen, centerOf(camera, pivot))
		gl.uniformMatrix4fv(at("view"), false, view)
		gl.uniformMatrix4fv(at("projection"), false, project(view, seen.distance, width / height))
		gl.uniform1f(at("top"), cut ?? 1e9)
		gl.uniform1i(at("image"), 0)
		gl.activeTexture(gl.TEXTURE0)
		solid.forEach(paint)
		clear.sort((a, b) => depthOf(view, b.draw.center) - depthOf(view, a.draw.center))
		gl.enable(gl.BLEND)
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
		gl.depthMask(false)
		clear.forEach(paint)
		gl.depthMask(true)
		gl.disable(gl.BLEND)
		gl.bindVertexArray(null)
	}
	return {
		camera,
		draw,
		show,
		pan: (dx: number, dy: number) => pan(camera, canvas, dx, dy),
		setProjection(next: Projection) {
			projection = next
		},
		setLens(next: number) {
			lens = next
		},
		setCut(height: number | null) {
			cut = height
		},
		drawBare() {
			sky = false
			draw()
			sky = true
		},
		setTexture(index: number, image: ImageBitmap) {
			textures[index] = mipmapped(gl, image)
		},
		dispose() {
			for (const b of buffers) gl.deleteBuffer(b)
			for (const { vao } of [...solid, ...clear]) gl.deleteVertexArray(vao)
			for (const t of textures) if (t) gl.deleteTexture(t)
			gl.deleteProgram(program)
			gl.getExtension("WEBGL_lose_context")?.loseContext()
		},
	}
}

export type WorldViewer = ReturnType<typeof worldViewer>
