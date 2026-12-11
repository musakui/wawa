/// <reference path="./wa.d.ts" />
import initScene from '#wa/scene'

const VERT_SRC = `#version 300 es
in vec3 aPos;
in vec3 aNormal;
in vec3 aColor;
out vec3 vNormal;
out vec3 vColor;
uniform mat4 uMVP;
uniform mat3 uNormal;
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

/** @typedef {{}} SceneNode */
/** @typedef {ReturnType<typeof import('./geom').makeMesh>} SceneMesh */

const memory = new WebAssembly.Memory({ initial: 1, maximum: 16 })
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

		/** @returns {SceneNode} */
		sceneInit() {
			scene.scene_init()
			return scene.create_node(null)
		},
		/**
		 * @param {SceneNode | null} [parent]
		 * @returns {SceneNode}
		 */
		createNode(parent) {
			return scene.create_node(parent ?? null)
		},
		/** @param {SceneNode | null} [parent] */
		destroyNode(node) {
			return scene.destroy_node(node)
		},
		/**
		 * @param {SceneNode} node
		 * @param {SceneNode | null} [parent]
		 */
		setParent(node, parent) {
			return scene.set_parent(node, parent ?? null)
		},
		sceneUpdate() {
			scene.update_world_matrices()
		},
		/**
		 * @param {SceneNode} node
		 * @param {SceneMesh} mesh
		 */
		renderable(node, mesh) {
			this.renderables.push({ node, mesh })
		},

		/**
		 * @param {SceneNode} node
		 * @param {number} x
		 * @param {number} y
		 * @param {number} z
		 */
		nodeTranslate(node, x, y, z) {
			scene.set_translation(node, x, y, z)
		},
		/**
		 * @param {SceneNode} node
		 * @param {number} dx
		 * @param {number} dy
		 * @param {number} dz
		 */
		nodeTranslateBy(node, dx, dy, dz) {
			scene.translate_by(node, dx, dy, dz)
		},
		/**
		 * @param {SceneNode} node
		 * @param {number} s
		 */
		nodeScale(node, s) {
			scene.set_scale(node, s, s, s)
		},
		/**
		 * @param {SceneNode} node
		 * @param {number} dx
		 * @param {number} dy
		 * @param {number} dz
		 */
		nodeScaleBy(node, dx, dy, dz) {
			scene.scale_by(node, dx, dy, dz)
		},
		/**
		 * @param {SceneNode} node
		 * @param {number} qx
		 * @param {number} qy
		 * @param {number} qz
		 * @param {number} qw
		 */
		nodeRot(node, qx, qy, qz, qw) {
			scene.set_rotation(node, qx, qy, qz, qw)
		},
		/**
		 * @param {SceneNode} node
		 * @param {number} rx
		 * @param {number} ry
		 * @param {number} rz
		 */
		nodeRotEuler(node, rx, ry, rz) {
			scene.set_rotation_euler(node, rx, ry, rz)
		},
		/**
		 * @param {SceneNode} node
		 * @param {number} rx
		 * @param {number} ry
		 * @param {number} rz
		 */
		nodeRotBy(node, rx, ry, rz) {
			scene.rotate_euler(node, rx, ry, rz)
		},

		/**
		 * @param {number} fovy
		 * @param {number} aspect
		 * @param {number} near
		 * @param {number} far
		 */
		setPerspective(fovy, aspect, near, far) {
			scene.set_perspective(fovy, aspect, near, far)
		},
		/**
		 * @param {number} eyeX
		 * @param {number} eyeY
		 * @param {number} eyeZ
		 * @param {number} targetX
		 * @param {number} targetY
		 * @param {number} targetZ
		 */
		setCamera(eyeX, eyeY, eyeZ, targetX, targetY, targetZ) {
			scene.set_eye(eyeX, eyeY, eyeZ)
			scene.set_target(targetX, targetY, targetZ)
			scene.update_camera()
		},

		/**
		 * @param {number} w
		 * @param {number} h
		 */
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

		/** @param {SceneMesh} mesh */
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
