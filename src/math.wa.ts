declare namespace Math {
	function sin(x: f32): f32
	function cos(x: f32): f32
	function tan(x: f32): f32
}

const HALF = f32.const(0.5)
const ZERO = f32.const(0)
const ONE = f32.const(1)
const TWO = f32.const(2)

// signs applied to the shuffled `b` in `quat_mul`
const QSIGN_X = f32x4.of(1, -1, 1, -1)
const QSIGN_Y = f32x4.of(1, 1, -1, -1)
const QSIGN_Z = f32x4.of(-1, 1, 1, -1)

// ── vectors ──

/** The vector `(x, y, z)` in the first three lanes. */
export function vec3_v128(x: f32, y: f32, z: f32) {
	return f32x4.replace_lane(f32x4.replace_lane(f32x4.splat(x), 1, y), 2, z)
}

/** The vector `(x, y, z, w)`. */
export function vec4_v128(x: f32, y: f32, z: f32, w: f32) {
	return f32x4.replace_lane(vec3_v128(x, y, z), 3, w)
}

/** The first three lanes of `v`. */
function xyz(v: v128): [f32, f32, f32] {
	return [f32x4.extract_lane(v, 0), f32x4.extract_lane(v, 1), f32x4.extract_lane(v, 2)]
}

function normalize3(x: f32, y: f32, z: f32): [f32, f32, f32] {
	const len = f32.sqrt(f32.add(f32.add(f32.mul(x, x), f32.mul(y, y)), f32.mul(z, z)))
	return [f32.div(x, len), f32.div(y, len), f32.div(z, len)]
}

/** Cross product `a × b` of the vectors `(ax, ay, az)` and `(bx, by, bz)`. */
function cross3(ax: f32, ay: f32, az: f32, bx: f32, by: f32, bz: f32): [f32, f32, f32] {
	return [
		f32.sub(f32.mul(ay, bz), f32.mul(az, by)),
		f32.sub(f32.mul(az, bx), f32.mul(ax, bz)),
		f32.sub(f32.mul(ax, by), f32.mul(ay, bx)),
	]
}

// ── quaternions ──

/** Normalize the quaternion `q = (x, y, z, w)`. */
export function quat_normalize(q: v128) {
	const sq = f32x4.mul(q, q)
	// add each lane to the one two over, then to its neighbour: every lane holds `x² + y² + z² + w²`
	const pair = f32x4.add(
		sq,
		i8x16.shuffle(sq, sq, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2, 3, 4, 5, 6, 7),
	)
	const sum = f32x4.add(
		pair,
		i8x16.shuffle(pair, pair, 4, 5, 6, 7, 0, 1, 2, 3, 12, 13, 14, 15, 8, 9, 10, 11),
	)
	return f32x4.div(q, f32x4.sqrt(sum))
}

/**
 * Hamilton product `a * b` of the quaternions `(x, y, z, w)`.
 *
 * Expanded by the lanes of `a`, each scaling a signed permutation of `b`
 */
export function quat_mul(a: v128, b: v128) {
	// (bw, bz, by, bx)
	const bx = i8x16.shuffle(b, b, 12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3)
	// (bz, bw, bx, by)
	const by = i8x16.shuffle(b, b, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2, 3, 4, 5, 6, 7)
	// (by, bx, bw, bz)
	const bz = i8x16.shuffle(b, b, 4, 5, 6, 7, 0, 1, 2, 3, 12, 13, 14, 15, 8, 9, 10, 11)

	// aw * (bx, by, bz, bw) + ax * (bw, -bz, by, -bx) + ay * (bz, bw, -bx, -by) + az * (-by, bx, bw, -bz)
	return f32x4.add(
		f32x4.add(
			f32x4.mul(f32x4.splat(f32x4.extract_lane(a, 3)), b),
			f32x4.mul(f32x4.splat(f32x4.extract_lane(a, 0)), f32x4.mul(bx, QSIGN_X)),
		),
		f32x4.add(
			f32x4.mul(f32x4.splat(f32x4.extract_lane(a, 1)), f32x4.mul(by, QSIGN_Y)),
			f32x4.mul(f32x4.splat(f32x4.extract_lane(a, 2)), f32x4.mul(bz, QSIGN_Z)),
		),
	)
}

/** Build the quaternion `(x, y, z, w)` from Euler angles in `Y*X*Z` order. */
export function quat_from_euler(rx: f32, ry: f32, rz: f32) {
	const hx = f32.mul(rx, HALF)
	const hy = f32.mul(ry, HALF)
	const hz = f32.mul(rz, HALF)

	// ((0, sy, 0, cy) * (sx, 0, 0, cx)) * (0, 0, sz, cz)
	return quat_mul(
		quat_mul(
			vec4_v128(ZERO, Math.sin(hy), ZERO, Math.cos(hy)),
			vec4_v128(Math.sin(hx), ZERO, ZERO, Math.cos(hx)),
		),
		vec4_v128(ZERO, ZERO, Math.sin(hz), Math.cos(hz)),
	)
}

// ── mat4 (column-major) ──

/** Column `b` of `a * b`, from the columns of `a`. */
function mul_col(bc: v128, a0: v128, a1: v128, a2: v128, a3: v128) {
	return f32x4.add(
		f32x4.add(
			f32x4.mul(a0, f32x4.splat(f32x4.extract_lane(bc, 0))),
			f32x4.mul(a1, f32x4.splat(f32x4.extract_lane(bc, 1))),
		),
		f32x4.add(
			f32x4.mul(a2, f32x4.splat(f32x4.extract_lane(bc, 2))),
			f32x4.mul(a3, f32x4.splat(f32x4.extract_lane(bc, 3))),
		),
	)
}

/** The `mat4` product `a * b`. */
export function mat4_mul(
	a0: v128,
	a1: v128,
	a2: v128,
	a3: v128,
	b0: v128,
	b1: v128,
	b2: v128,
	b3: v128,
): [v128, v128, v128, v128] {
	return [
		mul_col(b0, a0, a1, a2, a3),
		mul_col(b1, a0, a1, a2, a3),
		mul_col(b2, a0, a1, a2, a3),
		mul_col(b3, a0, a1, a2, a3),
	]
}

/** A perspective projection `mat4` (`fovy` in radians). */
export function mat4_perspective(
	fovy: f32,
	aspect: f32,
	near: f32,
	far: f32,
): [v128, v128, v128, v128] {
	const f = f32.div(ONE, Math.tan(f32.mul(fovy, HALF)))
	const nf = f32.sub(near, far)
	return [
		vec4_v128(f32.div(f, aspect), ZERO, ZERO, ZERO),
		vec4_v128(ZERO, f, ZERO, ZERO),
		vec4_v128(ZERO, ZERO, f32.div(f32.add(far, near), nf), f32.const(-1)),
		vec4_v128(ZERO, ZERO, f32.div(f32.mul(TWO, f32.mul(far, near)), nf), ZERO),
	]
}

/** A look-at view `mat4` from the `eye` and `target` positions (`up = (0, 1, 0)`). */
export function mat4_look_at(eye: v128, target: v128): [v128, v128, v128, v128] {
	const [ex, ey, ez] = xyz(eye)
	const [tx, ty, tz] = xyz(target)

	// forward = normalize(eye - target)
	const [fx, fy, fz] = normalize3(f32.sub(ex, tx), f32.sub(ey, ty), f32.sub(ez, tz))
	// side = normalize(cross(up, forward)) = normalize(fz, 0, -fx)
	const [sx, , sz] = normalize3(fz, ZERO, f32.neg(fx))
	// up' = cross(forward, side)
	const [ux, uy, uz] = cross3(fx, fy, fz, sx, ZERO, sz)

	return [
		vec4_v128(sx, ux, fx, ZERO),
		vec4_v128(ZERO, uy, fy, ZERO),
		vec4_v128(sz, uz, fz, ZERO),
		// translation: -S·eye (the side vector has no `y`)
		vec4_v128(
			f32.neg(f32.add(f32.mul(sx, ex), f32.mul(sz, ez))),
			f32.neg(f32.add(f32.add(f32.mul(ux, ex), f32.mul(uy, ey)), f32.mul(uz, ez))),
			f32.neg(f32.add(f32.add(f32.mul(fx, ex), f32.mul(fy, ey)), f32.mul(fz, ez))),
			ONE,
		),
	]
}

/** The rotation `mat4` of the quaternion `q = (x, y, z, w)`. */
export function mat4_from_quat(q: v128): [v128, v128, v128, v128] {
	const x = f32x4.extract_lane(q, 0)
	const y = f32x4.extract_lane(q, 1)
	const z = f32x4.extract_lane(q, 2)
	const w = f32x4.extract_lane(q, 3)
	const xx = f32.mul(x, x)
	const yy = f32.mul(y, y)
	const zz = f32.mul(z, z)
	const xy = f32.mul(x, y)
	const xz = f32.mul(x, z)
	const yz = f32.mul(y, z)
	const wx = f32.mul(w, x)
	const wy = f32.mul(w, y)
	const wz = f32.mul(w, z)

	return [
		vec4_v128(
			f32.sub(ONE, f32.mul(f32.add(yy, zz), TWO)),
			f32.mul(f32.add(xy, wz), TWO),
			f32.mul(f32.sub(xz, wy), TWO),
			ZERO,
		),
		vec4_v128(
			f32.mul(f32.sub(xy, wz), TWO),
			f32.sub(ONE, f32.mul(f32.add(xx, zz), TWO)),
			f32.mul(f32.add(yz, wx), TWO),
			ZERO,
		),
		vec4_v128(
			f32.mul(f32.add(xz, wy), TWO),
			f32.mul(f32.sub(yz, wx), TWO),
			f32.sub(ONE, f32.mul(f32.add(xx, yy), TWO)),
			ZERO,
		),
		f32x4.of(0, 0, 0, 1),
	]
}
