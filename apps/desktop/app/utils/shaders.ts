const POSE = `
uniform highp sampler2D bones;
in vec3 position;
in uvec4 joints;
in vec4 weights;
mat4 bone(uint index) {
	int y = int(index);
	return mat4(
		texelFetch(bones, ivec2(0, y), 0),
		texelFetch(bones, ivec2(1, y), 0),
		texelFetch(bones, ivec2(2, y), 0),
		texelFetch(bones, ivec2(3, y), 0)
	);
}
vec4 posed() {
	mat4 m = weights.x * bone(joints.x);
	if (weights.y > 0.0) m += weights.y * bone(joints.y);
	if (weights.z > 0.0) m += weights.z * bone(joints.z);
	if (weights.w > 0.0) m += weights.w * bone(joints.w);
	return m * vec4(position, 1.0);
}`

const LINE_VERTEX = `#version 300 es
uniform mat4 view;
uniform mat4 projection;
${POSE}
out float depth;
void main() {
	vec4 p = view * posed();
	depth = -p.z;
	gl_Position = projection * p;
}`

const LINE_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 ink;
uniform vec2 range;
in float depth;
out vec4 result;
void main() {
	float a = mix(1.0, 0.18, clamp((depth - range.x) / max(range.y - range.x, 1e-6), 0.0, 1.0));
	result = vec4(ink * a, a);
}`

const SURFACE_VERTEX = `#version 300 es
uniform mat4 view;
uniform mat4 projection;
${POSE}
in vec2 uv;
out vec3 place;
out vec2 coord;
void main() {
	vec4 p = view * posed();
	place = p.xyz;
	coord = uv;
	gl_Position = projection * p;
}`

const SURFACE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform bool textured;
uniform bool known;
uniform bool alpha;
uniform float phase;
uniform float cutoff;
uniform vec4 tint;
in vec3 place;
in vec2 coord;
out vec4 result;
void main() {
	vec4 p = textured ? texture(image, coord, -0.6) : vec4(1.0);
	vec4 c = vec4(p.rgb / max(p.a, 1e-4), p.a) * tint;
	if (alpha) {
		if (c.a <= max(cutoff, 0.004) || (phase < 0.5) != (c.a >= 0.98)) discard;
	} else {
		c.a = 1.0;
	}
	vec3 rgb = c.rgb;
	if (!known || !textured) {
		vec3 n = normalize(cross(dFdx(place), dFdy(place)));
		rgb *= 0.5 + 0.5 * abs(dot(n, normalize(vec3(-0.3, 0.5, 0.8))));
	}
	result = vec4(rgb * c.a, c.a);
}`

export function contextOf(canvas: HTMLCanvasElement): WebGL2RenderingContext {
	const gl = canvas.getContext("webgl2", { antialias: true })
	if (!gl) throw new Error("WebGL2 を利用できません")
	return gl
}

export function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string, attributes: string[]) {
	const program = gl.createProgram()
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, fragment],
	] as const) {
		const shader = gl.createShader(type)!
		gl.shaderSource(shader, source)
		gl.compileShader(shader)
		gl.attachShader(program, shader)
		gl.deleteShader(shader)
	}
	attributes.forEach((name, i) => gl.bindAttribLocation(program, i, name))
	gl.linkProgram(program)
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "")
	const uniforms = new Map<string, WebGLUniformLocation | null>()
	return {
		program,
		at: (name: string) => {
			if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name))
			return uniforms.get(name)!
		},
	}
}

export type Program = ReturnType<typeof compile>

export const programs = (gl: WebGL2RenderingContext) => ({
	line: compile(gl, LINE_VERTEX, LINE_FRAGMENT, ["position", "joints", "weights"]),
	surface: compile(gl, SURFACE_VERTEX, SURFACE_FRAGMENT, ["position", "joints", "weights", "uv"]),
})
