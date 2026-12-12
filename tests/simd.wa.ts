function bump(v: v128): v128 {
	return i32x4.add(v, i32x4.of(1, 1, 1, 1))
}

// v128 stays inside the module: JS sees only the i32
// test: any_positive(1) => 1
// test: any_positive(-5) => 0
export function any_positive(x: i32) {
	const v = bump(i32x4.splat(x))
	return v128.any_true(i32x4.gt_s(v, i32x4.of(0, 0, 0, 0)))
}

// test: mixed(4) => 1
export function mixed(a: f32) {
	const scale = f32x4.of(0.5, 0.5, 2, 2)
	const wide = f32x4.mul(f32x4.splat(a), scale)
	return v128.any_true(f32x4.gt(wide, f32x4.of(1, 1, 1, 1)))
}

// test: wide_lanes() => 1
export function wide_lanes() {
	const v = i64x2.add(i64x2.of(10, 9007199254740993n), i64x2.of(-1, 1n))
	return v128.any_true(v128.xor(v, f64x2.of(1.5, -2)))
}

// wat: /\(i32x4\.extract_lane 2 \(local\.get \$v\)\)/
// test: lane_swap(3, 4) => 7
export function lane_swap(a: i32, b: i32) {
	const v = i32x4.replace_lane(i32x4.splat(a), 2, b)
	return i32.add(i32x4.extract_lane(v, 0), i32x4.extract_lane(v, 2))
}

// test: float_lane(2) => 6
export function float_lane(a: f64) {
	const v = f64x2.replace_lane(f64x2.splat(a), 1, f64.add(a, f64.const(1)))
	return f64.mul(f64x2.extract_lane(v, 1), f64x2.extract_lane(v, 0))
}

// lane 3 is -2 read as unsigned (65534), lane 0 is -1 read as signed
// test: narrow_lanes(-1) => 65534 - 1
export function narrow_lanes(x: i32) {
	const v = i16x8.replace_lane(i16x8.splat(x), 3, i32.const(-2))
	return i32.add(i16x8.extract_lane_u(v, 3), i16x8.extract_lane_s(v, 0))
}

// lane 0 of the reversed vector is the 255 byte, read as unsigned and as signed
// wat: /\(i8x16\.shuffle 15 14 13/
// test: reversed() => 255 - 1
export function reversed() {
	const v = i8x16.of(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255)
	const r = i8x16.shuffle(v, v, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0)
	return i32.add(i8x16.extract_lane_u(r, 0), i8x16.extract_lane_s(r, 0))
}

// 200 + 100 saturates to 255, and wraps to 44
// 255 saturated, and 300 wrapped to 44
// test: saturate() => 255 + 44 * 1000
export function saturate() {
	const a = i8x16.splat(i32.const(200))
	const b = i8x16.splat(i32.const(100))
	const sat = i8x16.extract_lane_u(i8x16.add_sat_u(a, b), 0)
	return i32.add(sat, i32.mul(i8x16.extract_lane_u(i8x16.add(a, b), 0), i32.const(1000)))
}

// -1 is the largest unsigned value
// unsigned, -1 is the larger one
// test: minimums() => 1 * 1000 + -1
export function minimums() {
	const a = i32x4.splat(i32.const(-1))
	const b = i32x4.splat(i32.const(1))
	const unsigned = i32x4.extract_lane(i32x4.min_u(a, b), 0)
	return i32.add(i32.mul(unsigned, i32.const(1000)), i32x4.extract_lane(i32x4.min_s(a, b), 0))
}

// test: shifts(-16) => 0x0fffffff + -1
export function shifts(x: i32) {
	const v = i32x4.splat(x)
	return i32.add(
		i32x4.extract_lane(i32x4.shr_u(v, i32.const(4)), 0),
		i32x4.extract_lane(i32x4.shr_s(v, i32.const(4)), 0),
	)
}

// the sign bits of lanes 0 and 2 are 0b101, not every lane is nonzero, and some are
// test: masks() => 5 * 100 + 1 * 10 + 0 + 1
export function masks() {
	const signs = i8x16.of(-1, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
	const every = v128.any_true(signs)
	const bits = i8x16.bitmask(signs)
	const all = i32x4.all_true(i32x4.splat(i32.const(3)))
	const none = i32x4.all_true(i32x4.of(1, 0, 1, 1))
	return i32.add(
		i32.mul(bits, i32.const(100)),
		i32.add(i32.mul(all, i32.const(10)), i32.add(none, every)),
	)
}

// test: widening() => -2 + 24 + 40000
export function widening() {
	const extended = i16x8.extend_low_i8x16_s(i8x16.splat(i32.const(-2)))
	const dot = i32x4.dot_i16x8_s(i16x8.splat(i32.const(3)), i16x8.splat(i32.const(4)))
	const product = i16x8.extmul_low_i8x16_u(i8x16.splat(i32.const(200)), i8x16.splat(i32.const(200)))
	return i32.add(
		i32.add(i16x8.extract_lane_s(extended, 0), i32x4.extract_lane(dot, 0)),
		i16x8.extract_lane_u(product, 0),
	)
}

// test: narrowed() => 127 + -128
export function narrowed() {
	const n = i8x16.narrow_i16x8_s(i16x8.splat(i32.const(300)), i16x8.splat(i32.const(-300)))
	return i32.add(i8x16.extract_lane_s(n, 0), i8x16.extract_lane_s(n, 8))
}

// lane 2 asks for an index past the end, which gives 0
// lane 2 asks for index 99, which is past the end, so it is 0 and adds nothing
// test: swizzled() => 13 + 10 * 1000
export function swizzled() {
	const v = i8x16.of(10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25)
	const pick = i8x16.of(3, 0, 99, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
	const r = i8x16.swizzle(v, pick)
	return i32.add(
		i32.add(i8x16.extract_lane_u(r, 0), i32.mul(i8x16.extract_lane_u(r, 1), i32.const(1000))),
		i32.mul(i8x16.extract_lane_u(r, 2), i32.const(100)),
	)
}

// test: popcount() => 3
export function popcount() {
	return i8x16.extract_lane_u(i8x16.popcnt(i8x16.splat(i32.const(11))), 7)
}

// test: absolute() => 5n
export function absolute() {
	return i64x2.extract_lane(i64x2.abs(i64x2.splat(i64.const(-5))), 1)
}

// another module can call this one, so it can take and return v128. Only a call from JS fails.
// wat: /\(func \$add_lanes \(export "add_lanes"\) \(param \$a v128\) \(param \$b v128\) \(result v128\)/
export function add_lanes(a: v128, b: v128): v128 {
	return i32x4.add(a, b)
}
