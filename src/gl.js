import initScene from '#wa/scene'

const VERT_SRC = `#version 300 es
in vec3 aPos;
in vec3 aNormal;
in vec3 aColor;
uniform mat4 uMVP;
uniform mat3 uNormal;
out vec3 vNormal;
out vec3 vColor;
void main() {
	gl_Position = uMVP * vec4(aPos, 1.0);
	vNormal = uNormal * aNormal;
	vColor = aColor;
}`

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec3 vNormal;
in vec3 vColor;
out vec4 fragColor;
void main() {
	vec3 n = normalize(vNormal);
	vec3 lightDir = normalize(vec3(0.4, 0.8, 0.5));
	float diff = max(dot(n, lightDir), 0.0);
	fragColor = vec4(vColor * (0.3 + diff * 0.8), 1.0);
}`

const memory = new WebAssembly.Memory({ initial: 2, maximum: 16 })
const scene = (await initScene({ Math, env: { memory } })).exports

const mvpView = new Float32Array(memory.buffer, scene.mvp_offset(), 16)
const nrmView = new Float32Array(memory.buffer, scene.nrm_offset(), 9)

/** @param {HTMLCanvasElement} canvas */
export function initGL(canvas) {
	const gl = canvas.getContext('webgl2', { antialias: true })

	const prog = gl.createProgram()
	gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT_SRC))
	gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC))
	gl.linkProgram(prog)

	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
		throw new Error(gl.getProgramInfoLog(prog) ?? 'shader link failed')
	}
	gl.useProgram(prog)

	gl.enable(gl.DEPTH_TEST)
	gl.depthFunc(gl.LEQUAL)
	gl.clearColor(0.043, 0.051, 0.063, 1)

	const uMVP = gl.getUniformLocation(prog, 'uMVP')
	const uNormal = gl.getUniformLocation(prog, 'uNormal')

	const aPos = gl.getAttribLocation(prog, 'aPos')
	const aColor = gl.getAttribLocation(prog, 'aColor')
	const aNormal = gl.getAttribLocation(prog, 'aNormal')

	const app = {
		canvas,

		sceneInit() {
			scene.scene_init()
			return scene.create_node(null)
		},
		createNode(parent) {
			return scene.create_node(parent ?? null)
		},
		destroyNode(node) {
			return scene.destroy_node(node)
		},
		setParent(node, parent) {
			return scene.set_parent(node, parent ?? null)
		},
		sceneUpdate() {
			scene.update_world_matrices()
		},
		renderable(node, mesh) {
			this.renderables.push({ node, mesh })
		},

		// ── per-node transforms (TRS overwrite, per scene-graph.md §4) ──
		nodeTranslate(node, x, y, z) {
			scene.set_translation(node, x, y, z)
		},
		nodeTranslateBy(node, dx, dy, dz) {
			scene.translate_by(node, dx, dy, dz)
		},
		nodeScale(node, s) {
			scene.set_scale(node, s, s, s)
		},
		nodeScaleBy(node, dx, dy, dz) {
			scene.scale_by(node, dx, dy, dz)
		},
		nodeRot(node, qx, qy, qz, qw) {
			scene.set_rotation(node, qx, qy, qz, qw)
		},
		nodeRotEuler(node, rx, ry, rz) {
			scene.set_rotation_euler(node, rx, ry, rz)
		},
		nodeRotBy(node, rx, ry, rz) {
			scene.rotate_euler(node, rx, ry, rz)
		},

		// ── camera ──
		setPerspective(fovy, aspect, near, far) {
			scene.set_perspective(fovy, aspect, near, far)
		},
		setCamera(eyeX, eyeY, eyeZ, targetX, targetY, targetZ) {
			scene.set_eye(eyeX, eyeY, eyeZ)
			scene.set_target(targetX, targetY, targetZ)
			scene.update_camera()
		},

		// ── rendering ──
		resize(w, h) {
			gl.viewport(0, 0, w, h)
		},
		clear() {
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
		},
		renderables: [],
		render() {
			for (const o of this.renderables) {
				scene.compute_world_mvp(o.node)
				gl.bindVertexArray(o.mesh.vao)
				gl.uniformMatrix4fv(uMVP, false, mvpView)
				gl.uniformMatrix3fv(uNormal, false, nrmView)
				gl.drawElements(gl.TRIANGLES, o.mesh.indexCount, gl.UNSIGNED_SHORT, 0)
			}
			gl.bindVertexArray(null)
		},

		createMesh(mesh) {
			const vao = gl.createVertexArray()
			gl.bindVertexArray(vao)

			const posBuf = gl.createBuffer()
			gl.bindBuffer(gl.ARRAY_BUFFER, posBuf)
			gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW)
			gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0)
			gl.enableVertexAttribArray(aPos)

			const nrmBuf = gl.createBuffer()
			gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf)
			gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW)
			gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0)
			gl.enableVertexAttribArray(aNormal)

			const colBuf = gl.createBuffer()
			gl.bindBuffer(gl.ARRAY_BUFFER, colBuf)
			gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.DYNAMIC_DRAW)
			gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 0, 0)
			gl.enableVertexAttribArray(aColor)

			const idxBuf = gl.createBuffer()
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf)
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)

			gl.bindVertexArray(null)

			return { vao, indexCount: mesh.indexCount }
		},
	}

	return app
}

/**
 * @param {WebGL2RenderingContext} gl
 * @param {number} type
 * @param {string} src
 */
function compile(gl, type, src) {
	const sh = gl.createShader(type)
	gl.shaderSource(sh, src)
	gl.compileShader(sh)
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		throw new Error(gl.getShaderInfoLog(sh) ?? 'shader compile failed')
	}
	return sh
}
