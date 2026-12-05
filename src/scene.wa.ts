import {
	mat3_from_mat4,
	mat4_look_at,
	mat4_mul,
	mat4_perspective,
	mul3,
	quat_from_euler,
	quat_mul,
	quat_to_mat4,
	store3,
} from './math.wa.ts'

// TRS flags bits (@44)
const F_DIRTY = i32.const(1)
const F_ALIVE = i32.const(2)
const F_COMPUTED = i32.const(4)

// status codes
const OK = i32.const(0)
const E_DEAD = i32.const(1)
const E_CYCLE = i32.const(2)

// ── camera state ──
const VIEW = i32.const(0) // 64B mat4
const PROJ = i32.const(64) // 64B mat4
const MV = i32.const(128) // 64B mat4
const MVP = i32.const(192) // 64B mat4
const NORMAL = i32.const(256) // 9 f32
const EYE = i32.const(304) // 3 f32
const TARGET = i32.const(320) // 3 f32

// ── scratch memory (16-byte aligned) ──
const SCRATCH = i32.const(65536) // 64B local matrix
const WORLD_SCRATCH = i32.const(65600) // 64B world matrix
const PARENT_SCRATCH = i32.const(65664) // 64B parent world matrix

// quat scratch slots (16 bytes each, 16-byte aligned; QA..QC are used by math.wa.ts)
const QA = i32.const(65728)
const QB = i32.const(65744)
const QD = i32.const(65776)

class Node extends Struct<{
	alive: i32
	flags: i32
	t: v128
	r: v128
	s: v128
	w0: v128
	w1: v128
	w2: v128
	w3: v128
	parent: Node | null
	firstChild: Node | null
	nextSibling: Node | null
	nextLive: Node | null
}> {}

/** Byte offset of the `MVP` output (`16` `f32`) for uniform uploads. */
export function mvp_offset() {
	return MVP
}

/** Byte offset of the normal matrix output (`9` `f32`) for uniform uploads. */
export function nrm_offset() {
	return NORMAL
}

let liveHead: Node | null = null

function load_world(n: Node, ptr: i32) {
	v128.store(ptr, n.w0)
	v128.store(i32.add(ptr, i32.const(16)), n.w1)
	v128.store(i32.add(ptr, i32.const(32)), n.w2)
	v128.store(i32.add(ptr, i32.const(48)), n.w3)
}

function store_world(n: Node, ptr: i32) {
	n.w0 = v128.load(ptr)
	n.w1 = v128.load(i32.add(ptr, i32.const(16)))
	n.w2 = v128.load(i32.add(ptr, i32.const(32)))
	n.w3 = v128.load(i32.add(ptr, i32.const(48)))
}

function vec3_v128(x: f32, y: f32, z: f32) {
	return f32x4.replace_lane(f32x4.replace_lane(f32x4.splat(x), 1, y), 2, z)
}

function vec4_v128(x: f32, y: f32, z: f32, w: f32) {
	return f32x4.replace_lane(vec3_v128(x, y, z), 3, w)
}

// ── camera setters ──

/** Set perspective projection matrix (`fovy` in radians). */
export function set_perspective(fovy: f32, aspect: f32, near: f32, far: f32) {
	mat4_perspective(PROJ, fovy, aspect, near, far)
}

/** Set camera look-at target `(x, y, z)`. */
export function set_target(x: f32, y: f32, z: f32) {
	store3(TARGET, x, y, z)
}

/** Set camera eye position `(x, y, z)`. */
export function set_eye(x: f32, y: f32, z: f32) {
	store3(EYE, x, y, z)
}

/** Recompute `VIEW` from the current camera state. */
export function update_camera() {
	mat4_look_at(VIEW, EYE, TARGET)
}

/** Compute `MVP = PROJ * VIEW * world` and the `3x3` normal matrix from `VIEW * world`. */
export function compute_world_mvp(n: Node) {
	load_world(n, WORLD_SCRATCH)
	mat4_mul(MV, VIEW, WORLD_SCRATCH)
	mat3_from_mat4(NORMAL, MV)
	mat4_mul(MVP, PROJ, MV)
}

// local = T * R * S into scratch
function compose_local(n: Node) {
	const q = n.r
	quat_to_mat4(
		SCRATCH,
		f32x4.extract_lane(q, 0),
		f32x4.extract_lane(q, 1),
		f32x4.extract_lane(q, 2),
		f32x4.extract_lane(q, 3),
	)
	// scale columns 0..2 by sx, sy, sz (R * S scales columns)
	const s = n.s
	const sx = f32x4.extract_lane(s, 0)
	const sy = f32x4.extract_lane(s, 1)
	const sz = f32x4.extract_lane(s, 2)
	mul3(SCRATCH, sx, sx, sx)
	mul3(i32.add(SCRATCH, i32.const(16)), sy, sy, sy)
	mul3(i32.add(SCRATCH, i32.const(32)), sz, sz, sz)
	// translation in column 3
	const t = n.t
	store3(
		i32.add(SCRATCH, i32.const(48)),
		f32x4.extract_lane(t, 0),
		f32x4.extract_lane(t, 1),
		f32x4.extract_lane(t, 2),
	)
}

// ── API ──

/** Reset the scene graph live list. */
export function scene_init() {
	liveHead = null
}

/** Allocate a node (`parent = null` for a root node); returns `null` if parent is dead. */
export function create_node(parent: Node | null) {
	let z: Node | null = null
	if (parent !== null) {
		if (!parent.alive) return z
	}

	const n = new Node({
		alive: i32.const(1),
		flags: i32.or(F_DIRTY, F_ALIVE),
		t: f32x4.const(0, 0, 0, 0),
		r: f32x4.const(0, 0, 0, 1),
		s: f32x4.const(1, 1, 1, 0),
		w0: f32x4.const(1, 0, 0, 0),
		w1: f32x4.const(0, 1, 0, 0),
		w2: f32x4.const(0, 0, 1, 0),
		w3: f32x4.const(0, 0, 0, 1),
		parent: parent,
		firstChild: null,
		nextSibling: null,
		nextLive: liveHead,
	})
	liveHead = n
	if (parent !== null) {
		n.nextSibling = parent.firstChild
		parent.firstChild = n
	}
	const out: Node | null = n
	return out
}

/** Unlink `n` from its parent's child chain while keeping it alive. */
export function detach_node(n: Node) {
	if (!n.alive) return E_DEAD
	const p: Node | null = n.parent
	n.parent = null
	if (p === null) return OK
	let cur: Node | null = p.firstChild
	if (cur !== null) {
		if (Struct.eq(cur, n)) {
			p.firstChild = n.nextSibling
		} else {
			while (cur !== null) {
				const next: Node | null = cur.nextSibling
				if (next !== null) {
					if (Struct.eq(next, n)) {
						cur.nextSibling = n.nextSibling
						break
					}
				}
				cur = next
			}
		}
	}
	n.nextSibling = null
	return OK
}

/** Reparent `n` under `parent` (`null` for root), rejecting cycles with `E_CYCLE`. */
export function set_parent(n: Node, parent: Node | null) {
	if (!n.alive) return E_DEAD
	if (parent !== null) {
		if (!parent.alive) return E_DEAD
	}
	// walk up new parent's chain; reject if we meet n
	let anc: Node | null = parent
	while (anc !== null) {
		if (Struct.eq(anc, n)) return E_CYCLE
		anc = anc.parent
	}
	detach_node(n)
	n.parent = parent
	n.flags = i32.or(n.flags, F_DIRTY)
	if (parent !== null) {
		n.nextSibling = parent.firstChild
		parent.firstChild = n
	}
	return OK
}

/** Destroy node `n`; direct children become roots. */
export function destroy_node(n: Node) {
	if (!n.alive) return E_DEAD
	detach_node(n)
	n.alive = i32.const(0)
	n.flags = i32.const(0)
	let child: Node | null = n.firstChild
	while (child !== null) {
		const next: Node | null = child.nextSibling
		child.parent = null
		child.nextSibling = null
		child = next
	}
	n.firstChild = null
	// unlink from liveHead
	if (liveHead !== null) {
		if (Struct.eq(liveHead, n)) {
			liveHead = n.nextLive
		} else {
			let cur: Node | null = liveHead
			while (cur !== null) {
				const next: Node | null = cur.nextLive
				if (next !== null) {
					if (Struct.eq(next, n)) {
						cur.nextLive = n.nextLive
						break
					}
				}
				cur = next
			}
		}
	}
	n.nextLive = null
	return OK
}

/** Set local translation `(x, y, z)` on node `n`. */
export function set_translation(n: Node, x: f32, y: f32, z: f32) {
	if (!n.alive) return E_DEAD
	n.t = vec3_v128(x, y, z)
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Set local quaternion rotation `(x, y, z, w)` on node `n`. */
export function set_rotation(n: Node, x: f32, y: f32, z: f32, w: f32) {
	if (!n.alive) return E_DEAD
	n.r = vec4_v128(x, y, z, w)
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Set local scale `(x, y, z)` on node `n`. */
export function set_scale(n: Node, x: f32, y: f32, z: f32) {
	if (!n.alive) return E_DEAD
	n.s = vec3_v128(x, y, z)
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Add `(dx, dy, dz)` to node `n`'s local translation. */
export function translate_by(n: Node, dx: f32, dy: f32, dz: f32) {
	if (!n.alive) return E_DEAD
	n.t = f32x4.add(n.t, vec3_v128(dx, dy, dz))
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Multiply node `n`'s local scale by `(sx, sy, sz)`. */
export function scale_by(n: Node, sx: f32, sy: f32, sz: f32) {
	if (!n.alive) return E_DEAD
	n.s = f32x4.mul(n.s, vec3_v128(sx, sy, sz))
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Set local rotation from Euler angles `(rx, ry, rz)` in `Y*X*Z` order. */
export function set_rotation_euler(n: Node, rx: f32, ry: f32, rz: f32) {
	if (!n.alive) return E_DEAD
	quat_from_euler(QA, rx, ry, rz)
	n.r = v128.load(QA)
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Apply a local-space Euler rotation delta `(rx, ry, rz)` and renormalize. */
export function rotate_euler(n: Node, rx: f32, ry: f32, rz: f32) {
	if (!n.alive) return E_DEAD
	quat_from_euler(QD, rx, ry, rz)
	v128.store(QA, n.r)
	// quat = current * delta (local-space rotation)
	quat_mul(QB, QA, QD)
	// renormalize to guard against drift from repeated deltas
	const qx = f32.load(QB)
	const qy = f32.load(QB, { offset: 4 })
	const qz = f32.load(QB, { offset: 8 })
	const qw = f32.load(QB, { offset: 12 })
	const len = f32.sqrt(
		f32.add(f32.add(f32.mul(qx, qx), f32.mul(qy, qy)), f32.add(f32.mul(qz, qz), f32.mul(qw, qw))),
	)
	n.r = vec4_v128(f32.div(qx, len), f32.div(qy, len), f32.div(qz, len), f32.div(qw, len))
	n.flags = i32.or(n.flags, F_DIRTY)
	return OK
}

/** Recompute world matrices for all live nodes via a fixed-point sweep. */
export function update_world_matrices() {
	let cur: Node | null = liveHead
	while (cur !== null) {
		cur.flags = i32.and(cur.flags, i32.const(3))
		cur = cur.nextLive
	}

	while (i32.const(1)) {
		let changed = i32.const(0)
		cur = liveHead
		while (cur !== null) {
			if (!i32.and(cur.flags, F_COMPUTED)) {
				const p: Node | null = cur.parent
				if (p === null) {
					compose_local(cur)
					store_world(cur, SCRATCH)
					cur.flags = i32.or(cur.flags, F_COMPUTED)
					changed = i32.const(1)
				} else if (i32.and(p.flags, F_COMPUTED)) {
					compose_local(cur)
					load_world(p, PARENT_SCRATCH)
					mat4_mul(WORLD_SCRATCH, PARENT_SCRATCH, SCRATCH)
					store_world(cur, WORLD_SCRATCH)
					cur.flags = i32.or(cur.flags, F_COMPUTED)
					changed = i32.const(1)
				}
			}
			cur = cur.nextLive
		}
		if (!changed) break
	}
}
