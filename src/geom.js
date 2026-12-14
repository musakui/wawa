/**
 * Builds an indexed triangle mesh from per-face data. Each face: { c: [r,g,b], v: [[x,y,z], ...] }
 * with 3 or 4 verts (tri or quad). Normals are flat, derived from the face winding.
 *
 * @param {{ c: number[]; v: number[][] }[]} faces
 */
export function makeMesh(faces) {
	const vertCount = faces.reduce((n, f) => n + f.v.length, 0)
	const positions = new Float32Array(vertCount * 3)
	const normals = new Float32Array(vertCount * 3)
	const colors = new Float32Array(vertCount * 3)
	const indices = new Uint16Array(faces.reduce((n, f) => n + (f.v.length - 2) * 3, 0))

	let vi = 0
	let ii = 0
	faces.forEach((face) => {
		const base = vi
		face.v.forEach((p) => {
			positions.set(p, vi * 3)
			colors.set(face.c, vi * 3)
			vi++
		})
		// flat normal from the winding of the first three verts
		const [p0, p1, p2] = face.v
		const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]
		const w = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]
		const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
		for (let k = 0; k < face.v.length; k++) normals.set(n, (base + k) * 3)
		for (let k = 1; k < face.v.length - 1; k++) {
			indices.set([base, base + k, base + k + 1], ii)
			ii += 3
		}
	})

	return {
		positions,
		normals,
		colors,
		indices,
		vertexCount: vertCount,
		indexCount: indices.length,
	}
}

const T = 1.4
const A = [T, T, T]
const B = [-T, -T, T]
const C = [-T, T, -T]
const D = [T, -T, -T]

export const tetra = makeMesh([
	{ c: [0.13, 0.7, 0.67], v: [B, C, D] },
	{ c: [0.85, 0.3, 0.3], v: [A, D, C] },
	{ c: [0.35, 0.6, 0.25], v: [A, B, D] },
	{ c: [0.3, 0.5, 0.85], v: [A, C, B] },
])

export const cube = makeMesh([
	{
		c: [0.13, 0.7, 0.67],
		v: [
			[-1, -1, 1],
			[1, -1, 1],
			[1, 1, 1],
			[-1, 1, 1],
		],
	},
	{
		c: [0.9, 0.55, 0.2],
		v: [
			[-1, -1, -1],
			[-1, 1, -1],
			[1, 1, -1],
			[1, -1, -1],
		],
	},
	{
		c: [0.35, 0.6, 0.25],
		v: [
			[-1, 1, -1],
			[-1, 1, 1],
			[1, 1, 1],
			[1, 1, -1],
		],
	},
	{
		c: [0.45, 0.36, 0.64],
		v: [
			[-1, -1, -1],
			[1, -1, -1],
			[1, -1, 1],
			[-1, -1, 1],
		],
	},
	{
		c: [0.85, 0.3, 0.3],
		v: [
			[1, -1, -1],
			[1, 1, -1],
			[1, 1, 1],
			[1, -1, 1],
		],
	},
	{
		c: [0.3, 0.5, 0.85],
		v: [
			[-1, -1, -1],
			[-1, -1, 1],
			[-1, 1, 1],
			[-1, 1, -1],
		],
	},
])

const O = 1.0

export const octa = makeMesh([
	{
		c: [0.85, 0.55, 0.2],
		v: [
			[O, 0, 0],
			[0, O, 0],
			[0, 0, O],
		],
	},
	{
		c: [0.85, 0.55, 0.2],
		v: [
			[O, 0, 0],
			[0, 0, O],
			[0, -O, 0],
		],
	},
	{
		c: [0.85, 0.55, 0.2],
		v: [
			[O, 0, 0],
			[0, -O, 0],
			[0, 0, -O],
		],
	},
	{
		c: [0.85, 0.55, 0.2],
		v: [
			[O, 0, 0],
			[0, 0, -O],
			[0, O, 0],
		],
	},
	{
		c: [0.75, 0.35, 0.2],
		v: [
			[-O, 0, 0],
			[0, 0, O],
			[0, O, 0],
		],
	},
	{
		c: [0.75, 0.35, 0.2],
		v: [
			[-O, 0, 0],
			[0, O, 0],
			[0, 0, -O],
		],
	},
	{
		c: [0.75, 0.35, 0.2],
		v: [
			[-O, 0, 0],
			[0, 0, -O],
			[0, -O, 0],
		],
	},
	{
		c: [0.75, 0.35, 0.2],
		v: [
			[-O, 0, 0],
			[0, -O, 0],
			[0, 0, O],
		],
	},
])
