// wat: /\(memory \$mem \(export "mem"\) 1 4\)/
// wat: /\(i32\.store offset=8 align=4 /
// wat: /\(i32\.load offset=4 /
// wat: /\(v128\.store align=16 /
// wat: /\(memory\.fill /
// the memory attributes come before the lane, which comes before the operands
// wat: /\(v128\.store8_lane offset=2 15\s+\(local\.get \$addr\)/
export const mem = Memory.create<{ min: 1; max: 4 }>()

// test: roundtrip(8, 123) => 123
export function roundtrip(addr: i32, v: i32) {
	i32.store(addr, v)
	return i32.load(addr)
}

// a literal offset is added to the address, and the alignment is a promise about it
export function offsets(v: i32) {
	i32.store(i32.const(0), v, { offset: 8, align: 4 })
	return i32.load(i32.const(4), { offset: 4 })
}

// little endian: byte 1 of 0x11223344 is 0x33, and the 16 bits at byte 2 are 0x1122
// test: bytes(0x11223344) => 0x33 + 0x1122
export function bytes(v: i32) {
	i32.store(i32.const(0), v)
	return i32.add(i32.load8_u(i32.const(1)), i32.load16_s(i32.const(2)))
}

// the low 32 bits sign-extend, and the top byte is 0x0a
// test: wide(0x0a00000000000005n) => 15n
// test: wide(0xffffffffn) => -1n
export function wide(v: i64) {
	i64.store(i32.const(16), v)
	return i64.add(i64.load32_s(i32.const(16)), i64.load8_u(i32.const(23)))
}

// test: floats(2.5, 1.5) => 4
export function floats(a: f64, b: f32) {
	f64.store(i32.const(32), a)
	f32.store(i32.const(40), b)
	return f64.add(f64.load(i32.const(32)), f64.promote_f32(f32.load(i32.const(40))))
}

// test: vector(9) => 9
export function vector(x: i32) {
	v128.store(i32.const(48), i32x4.splat(x), { align: 16 })
	return i32x4.extract_lane(v128.load(i32.const(48)), 3)
}

// grow reports the old size, and fails at the limit
// test: resize() => 1 * 100 + (1 + 2)
export function resize() {
	const before = memory.size()
	const old = memory.grow(i32.const(1))
	return i32.add(i32.mul(before, i32.const(100)), i32.add(old, memory.size()))
}

// test: too_big() => -1
export function too_big() {
	return memory.grow(i32.const(100))
}

// test: fill_copy() => 0x07070707
export function fill_copy() {
	memory.fill(i32.const(64), i32.const(7), i32.const(4))
	memory.copy(i32.const(68), i32.const(64), i32.const(4))
	return i32.load(i32.const(68))
}

export function splat(addr: i32) {
	return i32x4.extract_lane(v128.load32_splat(addr), 2)
}

// eight bytes become eight 16-bit lanes
export function widen(addr: i32) {
	const v = v128.load8x8_s(addr)
	return i32.add(
		i16x8.extract_lane_s(v, 1),
		i32.mul(i16x8.extract_lane_s(v128.load8x8_u(addr), 1), i32.const(1000)),
	)
}

export function zeroed(addr: i32) {
	const v = v128.load32_zero(addr)
	return i32.add(
		i32x4.extract_lane(v, 0),
		i32.add(i32x4.extract_lane(v, 1), i32x4.extract_lane(v, 3)),
	)
}

// only lane 5 comes from memory, so lane 4 stays as it was
export function load_lane(addr: i32) {
	const v = v128.load16_lane(addr, i32x4.splat(i32.const(0x11111111)), 5)
	return i32.add(i16x8.extract_lane_u(v, 5), i16x8.extract_lane_u(v, 4))
}

export function store_lane(addr: i32, x: i32) {
	v128.store8_lane(addr, i8x16.splat(x), 15, { offset: 2 })
	return i32.load8_u(addr, { offset: 2 })
}

// the limits may be named by a type alias, which the checker resolves
type Pages = { min: 2; max: 3 }
export const aliased = Memory.create<Pages>()
