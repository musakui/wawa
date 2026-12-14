import {
	mat4_from_quat,
	mat4_look_at,
	mat4_mul,
	mat4_perspective,
	quat_from_euler,
	quat_mul,
	quat_normalize,
	vec3_v128,
	vec4_v128,
} from './math.wa.ts'

const ONE = f32.const(1)
const ZERO = f32.const(0)

// node flags
const F_DIRTY = i32.const(1) // the local transform changed, so the world matrix is stale
const F_ALIVE = i32.const(4)

// status codes
const OK = i32.const(0)
const E_DEAD = i32.const(1)
const E_CYCLE = i32.const(2)

// ── memory ──
// the default memory, which `gl.js` makes and reads the matrices from
Memory.import<{ min: 1 }>('env', 'memory')
const MVP = i32.const(0) // 64B mat4, uploaded as `uMVP`
const VIEW = i32.const(64) // 64B mat4
const PROJ = i32.const(128) // 64B mat4
const NORMAL = i32.const(192) // 9 f32, uploaded as `uNormal`

// identity matrix cols
const I0 = f32x4.of(1, 0, 0, 0)
const I1 = f32x4.of(0, 1, 0, 0)
const I2 = f32x4.of(0, 0, 1, 0)
const I3 = f32x4.of(0, 0, 0, 1)

// ── camera state ──
let EYE = f32x4.of(0, 0, 0, 0) // (x, y, z, _)
let TARGET = f32x4.of(0, 0, 0, 0) // (x, y, z, _)

let liveHead: Node | null = null

interface Node extends Struct {
	flags: i32
	tx: f32
	ty: f32
	tz: f32
	sx: f32
	sy: f32
	sz: f32
	r: v128
	w0: v128
	w1: v128
	w2: v128
	w3: v128
	parent: Node | null
	firstChild: Node | null
	nextSibling: Node | null
	nextLive: Node | null
}

/** Byte offset of the `MVP` output (`16` `f32`) for uniform uploads. */
export function mvp_offset() {
	return MVP
}

/** Byte offset of the normal matrix output (`9` `f32`) for uniform uploads. */
export function nrm_offset() {
	return NORMAL
}

// ── camera setters ──

/** Set perspective projection matrix (`fovy` in radians). */
export function set_perspective(fovy: f32, aspect: f32, near: f32, far: f32) {
	const [c0, c1, c2, c3] = mat4_perspective(fovy, aspect, near, far)
	store_mat4(PROJ, c0, c1, c2, c3)
}

/** Set camera look-at target `(x, y, z)`. */
export function set_target(x: f32, y: f32, z: f32) {
	TARGET = vec3_v128(x, y, z)
}

/** Set camera eye position `(x, y, z)`. */
export function set_eye(x: f32, y: f32, z: f32) {
	EYE = vec3_v128(x, y, z)
}

/** Recompute `VIEW` from the current camera state. */
export function update_camera() {
	const [c0, c1, c2, c3] = mat4_look_at(EYE, TARGET)
	store_mat4(VIEW, c0, c1, c2, c3)
}

/** Compute `MVP = PROJ * VIEW * world` and the `3x3` normal matrix from `VIEW * world`. */
export function compute_world_mvp(n: Node) {
	const [v0, v1, v2, v3] = load_mat4(VIEW)
	const [m0, m1, m2, m3] = mat4_mul(
		v0,
		v1,
		v2,
		v3,
		struct.get(n, 'w0'),
		struct.get(n, 'w1'),
		struct.get(n, 'w2'),
		struct.get(n, 'w3'),
	)
	// the upper-left 3x3 of `VIEW * world`, as a rotation-only normal matrix
	store_vec3(NORMAL, m0)
	store_vec3(i32.add(NORMAL, i32.const(12)), m1)
	store_vec3(i32.add(NORMAL, i32.const(24)), m2)

	const [p0, p1, p2, p3] = load_mat4(PROJ)
	const [x0, x1, x2, x3] = mat4_mul(p0, p1, p2, p3, m0, m1, m2, m3)
	store_mat4(MVP, x0, x1, x2, x3)
}

/** Reset the scene graph live list. */
export function scene_init() {
	liveHead = null
}

/** Allocate a node (`parent = null` for a root node); returns `null` if parent is dead. */
export function create_node(parent: Node | null) {
	if (some(parent)) {
		if (is_dead(ref.as_non_null(parent))) return maybe(null)
	}

	const n = Struct.create<Node>({
		flags: i32.or(F_DIRTY, F_ALIVE),
		tx: ZERO,
		ty: ZERO,
		tz: ZERO,
		sx: ONE,
		sy: ONE,
		sz: ONE,
		r: f32x4.of(0, 0, 0, 1),
		w0: I0,
		w1: I1,
		w2: I2,
		w3: I3,
		parent,
		firstChild: null,
		nextSibling: null,
		nextLive: liveHead,
	})

	liveHead = n
	if (some(parent)) {
		const p = ref.as_non_null(parent)
		struct.set(n, 'nextSibling', struct.get(p, 'firstChild'))
		struct.set(p, 'firstChild', n)
	}

	return maybe(n)
}

/** Unlink `n` from its parent's child chain while keeping it alive. */
export function detach_node(n: Node) {
	if (is_dead(n)) return E_DEAD
	const p = struct.get(n, 'parent')
	struct.set(n, 'parent', null)
	// a root's world matrix is its local one
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	if (ref.is_null(p)) return OK
	let cur = struct.get(ref.as_non_null(p), 'firstChild')
	if (some(cur)) {
		if (ref.eq(cur, n)) {
			struct.set(ref.as_non_null(p), 'firstChild', struct.get(n, 'nextSibling'))
		} else {
			while (some(cur)) {
				const at = ref.as_non_null(cur)
				const next = struct.get(at, 'nextSibling')
				if (ref.eq(next, n)) {
					struct.set(at, 'nextSibling', struct.get(n, 'nextSibling'))
					break
				}
				cur = next
			}
		}
	}
	struct.set(n, 'nextSibling', null)
	return OK
}

/** Reparent `n` under `parent` (`null` for root). */
export function set_parent(n: Node, parent: Node | null) {
	if (is_dead(n)) return E_DEAD
	if (some(parent)) {
		if (is_dead(ref.as_non_null(parent))) return E_DEAD
	}

	// walk up new parent's chain; reject if we meet n
	let anc = parent
	while (some(anc)) {
		if (ref.eq(anc, n)) return E_CYCLE
		anc = struct.get(ref.as_non_null(anc), 'parent')
	}

	detach_node(n)
	struct.set(n, 'parent', parent)
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	if (some(parent)) {
		const p = ref.as_non_null(parent)
		struct.set(n, 'nextSibling', struct.get(p, 'firstChild'))
		struct.set(p, 'firstChild', n)
	}
	return OK
}

/** Destroy node `n`; direct children become roots. */
export function destroy_node(n: Node) {
	if (is_dead(n)) return E_DEAD
	detach_node(n)
	struct.set(n, 'flags', i32.const(0))
	let child = struct.get(n, 'firstChild')
	while (some(child)) {
		const at = ref.as_non_null(child)
		const next = struct.get(at, 'nextSibling')
		struct.set(at, 'parent', null)
		struct.set(at, 'nextSibling', null)
		struct.set(at, 'flags', i32.or(struct.get(at, 'flags'), F_DIRTY))
		child = next
	}
	struct.set(n, 'firstChild', null)
	// unlink from liveHead
	if (some(liveHead)) {
		if (ref.eq(liveHead, n)) {
			liveHead = struct.get(n, 'nextLive')
		} else {
			let cur = liveHead
			while (some(cur)) {
				const at = ref.as_non_null(cur)
				const next = struct.get(at, 'nextLive')
				if (ref.eq(next, n)) {
					struct.set(at, 'nextLive', struct.get(n, 'nextLive'))
					break
				}
				cur = next
			}
		}
	}
	struct.set(n, 'nextLive', null)
	return OK
}

/** Set local translation `(x, y, z)` on node `n`. */
export function set_translation(n: Node, x: f32, y: f32, z: f32) {
	if (is_dead(n)) return E_DEAD
	struct.set(n, 'tx', x)
	struct.set(n, 'ty', y)
	struct.set(n, 'tz', z)
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Set local quaternion rotation `(x, y, z, w)` on node `n`. */
export function set_rotation(n: Node, x: f32, y: f32, z: f32, w: f32) {
	if (is_dead(n)) return E_DEAD
	struct.set(n, 'r', vec4_v128(x, y, z, w))
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Set local scale `(x, y, z)` on node `n`. */
export function set_scale(n: Node, x: f32, y: f32, z: f32) {
	if (is_dead(n)) return E_DEAD
	struct.set(n, 'sx', x)
	struct.set(n, 'sy', y)
	struct.set(n, 'sz', z)
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Add `(dx, dy, dz)` to node `n`'s local translation. */
export function translate_by(n: Node, dx: f32, dy: f32, dz: f32) {
	if (is_dead(n)) return E_DEAD
	struct.set(n, 'tx', f32.add(struct.get(n, 'tx'), dx))
	struct.set(n, 'ty', f32.add(struct.get(n, 'ty'), dy))
	struct.set(n, 'tz', f32.add(struct.get(n, 'tz'), dz))
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Multiply node `n`'s local scale by `(sx, sy, sz)`. */
export function scale_by(n: Node, sx: f32, sy: f32, sz: f32) {
	if (is_dead(n)) return E_DEAD
	struct.set(n, 'sx', f32.mul(struct.get(n, 'sx'), sx))
	struct.set(n, 'sy', f32.mul(struct.get(n, 'sy'), sy))
	struct.set(n, 'sz', f32.mul(struct.get(n, 'sz'), sz))
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Set local rotation from Euler angles `(rx, ry, rz)` in `Y*X*Z` order. */
export function set_rotation_euler(n: Node, rx: f32, ry: f32, rz: f32) {
	if (is_dead(n)) return E_DEAD
	struct.set(n, 'r', quat_from_euler(rx, ry, rz))
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Apply a local-space Euler rotation delta `(rx, ry, rz)` and renormalize. */
export function rotate_euler(n: Node, rx: f32, ry: f32, rz: f32) {
	if (is_dead(n)) return E_DEAD
	// quat = current * delta (local-space rotation), renormalized to guard against drift
	struct.set(n, 'r', quat_normalize(quat_mul(struct.get(n, 'r'), quat_from_euler(rx, ry, rz))))
	struct.set(n, 'flags', i32.or(struct.get(n, 'flags'), F_DIRTY))
	return OK
}

/** Recompute the world matrix of every node that changed. */
export function update_world_matrices() {
	let cur: Node | null = liveHead
	while (some(cur)) {
		const at = ref.as_non_null(cur)
		// every node is below a root, so a walk down from each root reaches them all
		if (ref.is_null(struct.get(at, 'parent'))) update_node(at, i32.const(0), I0, I1, I2, I3)
		cur = struct.get(at, 'nextLive')
	}
}

// helpers

/**
 * Recompute `n` when it changed or `force` says a node above it did, then the nodes below it.
 * `p0..p3` is the parent's world matrix.
 */
function update_node(n: Node, force: i32, p0: v128, p1: v128, p2: v128, p3: v128) {
	let changed = force
	if (i32.and(struct.get(n, 'flags'), F_DIRTY)) {
		changed = i32.const(1)
	}
	if (changed) {
		const [l0, l1, l2, l3] = compose_local(n)
		const [w0, w1, w2, w3] = mat4_mul(p0, p1, p2, p3, l0, l1, l2, l3)
		set_world(n, w0, w1, w2, w3)
		struct.set(n, 'flags', i32.and(struct.get(n, 'flags'), F_ALIVE))
	}

	let child = struct.get(n, 'firstChild')
	while (some(child)) {
		const at = ref.as_non_null(child)
		update_node(
			at,
			changed,
			struct.get(n, 'w0'),
			struct.get(n, 'w1'),
			struct.get(n, 'w2'),
			struct.get(n, 'w3'),
		)
		child = struct.get(at, 'nextSibling')
	}
}

// a nullable result, since TypeScript would narrow a local that is assigned a `Node`
function maybe(n: Node | null) {
	return n
}

function some(n: Node | null) {
	return i32.eqz(ref.is_null(n))
}

function is_dead(n: Node) {
	return i32.eqz(i32.and(struct.get(n, 'flags'), F_ALIVE))
}

function set_world(n: Node, c0: v128, c1: v128, c2: v128, c3: v128) {
	struct.set(n, 'w0', c0)
	struct.set(n, 'w1', c1)
	struct.set(n, 'w2', c2)
	struct.set(n, 'w3', c3)
}

/** The local matrix `T * R * S` of `n`. */
function compose_local(n: Node): [v128, v128, v128, v128] {
	// `R * S` scales columns 0..2 by sx, sy, sz
	const [r0, r1, r2] = mat4_from_quat(struct.get(n, 'r'))
	return [
		f32x4.mul(r0, f32x4.splat(struct.get(n, 'sx'))),
		f32x4.mul(r1, f32x4.splat(struct.get(n, 'sy'))),
		f32x4.mul(r2, f32x4.splat(struct.get(n, 'sz'))),
		vec4_v128(struct.get(n, 'tx'), struct.get(n, 'ty'), struct.get(n, 'tz'), ONE),
	]
}

// ── mat4 memory ──

function load_mat4(ptr: i32): [v128, v128, v128, v128] {
	return [
		v128.load(ptr),
		v128.load(ptr, { offset: 16 }),
		v128.load(ptr, { offset: 32 }),
		v128.load(ptr, { offset: 48 }),
	]
}

function store_mat4(ptr: i32, c0: v128, c1: v128, c2: v128, c3: v128) {
	v128.store(ptr, c0)
	v128.store(ptr, c1, { offset: 16 })
	v128.store(ptr, c2, { offset: 32 })
	v128.store(ptr, c3, { offset: 48 })
}

/** Store the first three lanes of `v` as 3 `f32` at `ptr`. */
function store_vec3(ptr: i32, v: v128) {
	f32.store(ptr, f32x4.extract_lane(v, 0))
	f32.store(ptr, f32x4.extract_lane(v, 1), { offset: 4 })
	f32.store(ptr, f32x4.extract_lane(v, 2), { offset: 8 })
}
