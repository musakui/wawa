declare namespace Math {
	function sin(x: f32): f32
	function cos(x: f32): f32
	function tan(x: f32): f32
}

// quat scratch slots (16 bytes each, 16-byte aligned)
const QA = i32.const(96320)
const QB = i32.const(96336)
const QC = i32.const(96352)

/** Store 3 `f32` values at `ptr`. */
export function store3(ptr: i32, x: f32, y: f32, z: f32) {
	f32.store(ptr, x)
	f32.store(ptr, y, { offset: 4 })
	f32.store(ptr, z, { offset: 8 })
}

/** Component-wise multiply the `vec3` at `ptr` by `(x, y, z)`. */
export function mul3(ptr: i32, x: f32, y: f32, z: f32) {
	store3(
		ptr,
		f32.mul(f32.load(ptr), x),
		f32.mul(f32.load(ptr, { offset: 4 }), y),
		f32.mul(f32.load(ptr, { offset: 8 }), z),
	)
}

/** Store 4 `f32` values at `ptr`. */
export function store4(ptr: i32, w: f32, x: f32, y: f32, z: f32) {
	f32.store(ptr, w)
	f32.store(ptr, x, { offset: 4 })
	f32.store(ptr, y, { offset: 8 })
	f32.store(ptr, z, { offset: 12 })
}

// ── SIMD mat4 helpers (world slots, camera matrices, and scratch are 16-byte aligned) ──

function zero16(o: i32) {
	const z = f32x4.const(0, 0, 0, 0)
	v128.store(o, z)
	v128.store(o, z, { offset: 16 })
	v128.store(o, z, { offset: 32 })
	v128.store(o, z, { offset: 48 })
}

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

/** Column-major `mat4` multiply: `o = a * b` (`o` must not alias `a` or `b`). */
export function mat4_mul(o: i32, a: i32, b: i32) {
	const a0 = v128.load(a)
	const a1 = v128.load(a, { offset: 16 })
	const a2 = v128.load(a, { offset: 32 })
	const a3 = v128.load(a, { offset: 48 })
	v128.store(o, mul_col(v128.load(b), a0, a1, a2, a3))
	v128.store(o, mul_col(v128.load(b, { offset: 16 }), a0, a1, a2, a3), { offset: 16 })
	v128.store(o, mul_col(v128.load(b, { offset: 32 }), a0, a1, a2, a3), { offset: 32 })
	v128.store(o, mul_col(v128.load(b, { offset: 48 }), a0, a1, a2, a3), { offset: 48 })
}


/** Write a perspective projection `mat4` to `o` (`fovy` in radians). */
export function mat4_perspective(o: i32, fovy: f32, aspect: f32, near: f32, far: f32) {
	zero16(o)
	const f = f32.div(f32.const(1), Math.tan(f32.mul(fovy, f32.const(0.5))))
	f32.store(o, f32.div(f, aspect))
	f32.store(o, f, { offset: 20 })
	f32.store(o, f32.div(f32.add(far, near), f32.sub(near, far)), { offset: 40 })
	f32.store(o, f32.const(-1), { offset: 44 })
	f32.store(o, f32.div(f32.mul(f32.const(2), f32.mul(far, near)), f32.sub(near, far)), {
		offset: 56,
	})
}

/** Write a look-at view `mat4` to `o` from `eye` and `target` pointers (`up = (0, 1, 0)`). */
export function mat4_look_at(o: i32, eye: i32, target: i32) {
	const ex = f32.load(eye)
	const ey = f32.load(eye, { offset: 4 })
	const ez = f32.load(eye, { offset: 8 })
	const tx = f32.load(target)
	const ty = f32.load(target, { offset: 4 })
	const tz = f32.load(target, { offset: 8 })

	// forward = normalize(eye - target)
	let fx = f32.sub(ex, tx)
	let fy = f32.sub(ey, ty)
	let fz = f32.sub(ez, tz)
	let len = f32.sqrt(f32.add(f32.add(f32.mul(fx, fx), f32.mul(fy, fy)), f32.mul(fz, fz)))
	fx = f32.div(fx, len)
	fy = f32.div(fy, len)
	fz = f32.div(fz, len)

	// side = normalize(cross(up, forward)) = normalize(fz, 0, -fx)
	len = f32.sqrt(f32.add(f32.mul(fz, fz), f32.mul(fx, fx)))
	const sx = f32.div(fz, len)
	const sz = f32.div(f32.mul(fx, f32.const(-1)), len)

	// up' = cross(forward, side)
	const ux = f32.mul(fy, sz)
	const uy = f32.sub(f32.mul(fz, sx), f32.mul(fx, sz))
	const uz = f32.mul(f32.mul(fy, sx), f32.const(-1))

	zero16(o)
	// column 0
	f32.store(o, sx)
	f32.store(o, ux, { offset: 4 })
	f32.store(o, fx, { offset: 8 })
	// column 1
	f32.store(o, uy, { offset: 20 })
	f32.store(o, fy, { offset: 24 })
	// column 2
	f32.store(o, sz, { offset: 32 })
	f32.store(o, uz, { offset: 36 })
	f32.store(o, fz, { offset: 40 })
	// column 3 (translation: -S·eye)
	f32.store(o, f32.neg(f32.add(f32.mul(sx, ex), f32.mul(sz, ez))), { offset: 48 })
	f32.store(o, f32.neg(f32.add(f32.add(f32.mul(ux, ex), f32.mul(uy, ey)), f32.mul(uz, ez))), {
		offset: 52,
	})
	f32.store(o, f32.neg(f32.add(f32.add(f32.mul(fx, ex), f32.mul(fy, ey)), f32.mul(fz, ez))), {
		offset: 56,
	})
	f32.store(o, f32.const(1), { offset: 60 })
}

/** Copy the upper-left 3x3 of `mat4` `m` into `mat3` `o` (rotation-only normal matrix). */
export function mat3_from_mat4(o: i32, m: i32) {
	f32.store(o, f32.load(m))
	f32.store(o, f32.load(m, { offset: 4 }), { offset: 4 })
	f32.store(o, f32.load(m, { offset: 8 }), { offset: 8 })
	f32.store(o, f32.load(m, { offset: 16 }), { offset: 12 })
	f32.store(o, f32.load(m, { offset: 20 }), { offset: 16 })
	f32.store(o, f32.load(m, { offset: 24 }), { offset: 20 })
	f32.store(o, f32.load(m, { offset: 32 }), { offset: 24 })
	f32.store(o, f32.load(m, { offset: 36 }), { offset: 28 })
	f32.store(o, f32.load(m, { offset: 40 }), { offset: 32 })
}

/** Convert quaternion `(x, y, z, w)` to a column-major rotation `mat4` at `o`. */
export function quat_to_mat4(o: i32, x: f32, y: f32, z: f32, w: f32) {
	const s = f32.const(2)
	const xx = f32.mul(x, x)
	const yy = f32.mul(y, y)
	const zz = f32.mul(z, z)
	const xy = f32.mul(x, y)
	const xz = f32.mul(x, z)
	const yz = f32.mul(y, z)
	const wx = f32.mul(w, x)
	const wy = f32.mul(w, y)
	const wz = f32.mul(w, z)

	// column 0
	f32.store(o, f32.sub(f32.const(1), f32.mul(f32.add(yy, zz), s)))
	f32.store(o, f32.mul(f32.add(xy, wz), s), { offset: 4 })
	f32.store(o, f32.mul(f32.sub(xz, wy), s), { offset: 8 })
	f32.store(o, f32.const(0), { offset: 12 })
	// column 1
	f32.store(o, f32.mul(f32.sub(xy, wz), s), { offset: 16 })
	f32.store(o, f32.sub(f32.const(1), f32.mul(f32.add(xx, zz), s)), { offset: 20 })
	f32.store(o, f32.mul(f32.add(yz, wx), s), { offset: 24 })
	f32.store(o, f32.const(0), { offset: 28 })
	// column 2
	f32.store(o, f32.mul(f32.add(xz, wy), s), { offset: 32 })
	f32.store(o, f32.mul(f32.sub(yz, wx), s), { offset: 36 })
	f32.store(o, f32.sub(f32.const(1), f32.mul(f32.add(xx, yy), s)), { offset: 40 })
	f32.store(o, f32.const(0), { offset: 44 })
	// column 3
	f32.store(o, f32.const(0), { offset: 48 })
	f32.store(o, f32.const(0), { offset: 52 })
	f32.store(o, f32.const(0), { offset: 56 })
	f32.store(o, f32.const(1), { offset: 60 })
}

/** Hamilton product `o = a * b` (`o` must not alias `a` or `b`). */
export function quat_mul(o: i32, a: i32, b: i32) {
	const ax = f32.load(a)
	const ay = f32.load(a, { offset: 4 })
	const az = f32.load(a, { offset: 8 })
	const aw = f32.load(a, { offset: 12 })
	const bx = f32.load(b)
	const by = f32.load(b, { offset: 4 })
	const bz = f32.load(b, { offset: 8 })
	const bw = f32.load(b, { offset: 12 })

	store4(
		o,
		f32.add(f32.add(f32.mul(aw, bx), f32.mul(ax, bw)), f32.sub(f32.mul(ay, bz), f32.mul(az, by))),
		f32.add(f32.add(f32.mul(aw, by), f32.mul(ay, bw)), f32.sub(f32.mul(az, bx), f32.mul(ax, bz))),
		f32.add(f32.add(f32.mul(aw, bz), f32.mul(az, bw)), f32.sub(f32.mul(ax, by), f32.mul(ay, bx))),
		f32.sub(f32.mul(aw, bw), f32.add(f32.add(f32.mul(ax, bx), f32.mul(ay, by)), f32.mul(az, bz))),
	)
}

/** Build a quaternion at `out` from Euler angles in `Y*X*Z` order (`out` must not alias `QA..QC`). */
export function quat_from_euler(out: i32, rx: f32, ry: f32, rz: f32) {
	const sx = Math.sin(f32.mul(rx, f32.const(0.5)))
	const cx = Math.cos(f32.mul(rx, f32.const(0.5)))
	const sy = Math.sin(f32.mul(ry, f32.const(0.5)))
	const cy = Math.cos(f32.mul(ry, f32.const(0.5)))
	const sz = Math.sin(f32.mul(rz, f32.const(0.5)))
	const cz = Math.cos(f32.mul(rz, f32.const(0.5)))

	// QA = qy = (0, sy, 0, cy)
	store4(QA, f32.const(0), sy, f32.const(0), cy)
	// QB = qx = (sx, 0, 0, cx)
	store4(QB, sx, f32.const(0), f32.const(0), cx)
	// QC = qy * qx
	quat_mul(QC, QA, QB)
	// QB = qz = (0, 0, sz, cz)
	store4(QB, f32.const(0), f32.const(0), sz, cz)

	// out = QC * qz
	quat_mul(out, QC, QB)
}

// unused for now

/** Copy a 16-byte-aligned `mat4` from `m` to `o`. */
export function mat4_copy(o: i32, m: i32) {
	v128.store(o, v128.load(m))
	v128.store(o, v128.load(m, { offset: 16 }), { offset: 16 })
	v128.store(o, v128.load(m, { offset: 32 }), { offset: 32 })
	v128.store(o, v128.load(m, { offset: 48 }), { offset: 48 })
}

/** Write the identity `mat4` to `o`. */
export function mat4_identity(o: i32) {
	v128.store(o, f32x4.const(1, 0, 0, 0))
	v128.store(o, f32x4.const(0, 1, 0, 0), { offset: 16 })
	v128.store(o, f32x4.const(0, 0, 1, 0), { offset: 32 })
	v128.store(o, f32x4.const(0, 0, 0, 1), { offset: 48 })
}
