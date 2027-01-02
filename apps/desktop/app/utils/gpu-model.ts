import type { Look } from "./looks"
import type { Vec } from "./matrix"
import type { Model } from "./mesh"

export interface Surface {
	name: string
	mesh: number
	points: Uint32Array
	buffer: WebGLBuffer
	vao: WebGLVertexArrayObject
	count: number
	center: Vec
	look: Look | null
}

export interface Wire {
	vao: WebGLVertexArrayObject
	points: WebGLBuffer
	lines: WebGLBuffer
	triangles: WebGLBuffer
}

const gather = <T extends Float32Array | Uint16Array | Uint8Array>(from: T, points: Uint32Array, size: number) => {
	const out = new (from.constructor as new (length: number) => T)(points.length * size)
	points.forEach((point, i) => {
		for (let k = 0; k < size; k++) out[i * size + k] = from[point * size + k]!
	})
	return out
}

export function upload(gl: WebGL2RenderingContext, model: Model) {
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

export function boneTexture(gl: WebGL2RenderingContext, count: number) {
	const texture = gl.createTexture()
	gl.activeTexture(gl.TEXTURE1)
	gl.bindTexture(gl.TEXTURE_2D, texture)
	gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 4, count)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
	const use = () => {
		gl.activeTexture(gl.TEXTURE1)
		gl.bindTexture(gl.TEXTURE_2D, texture)
		gl.activeTexture(gl.TEXTURE0)
	}
	return {
		texture,
		use,
		set(matrices: Float32Array) {
			gl.activeTexture(gl.TEXTURE1)
			gl.bindTexture(gl.TEXTURE_2D, texture)
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, count, gl.RGBA, gl.FLOAT, matrices)
			gl.activeTexture(gl.TEXTURE0)
		},
	}
}

export function morpher(gl: WebGL2RenderingContext, model: Model, wire: Wire, surfaces: Surface[]) {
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

export function mipmapped(gl: WebGL2RenderingContext, image: ImageBitmap): WebGLTexture {
	const texture = gl.createTexture()
	gl.activeTexture(gl.TEXTURE0)
	gl.bindTexture(gl.TEXTURE_2D, texture)
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
	gl.generateMipmap(gl.TEXTURE_2D)
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
	image.close()
	return texture
}
