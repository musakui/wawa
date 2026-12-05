const ones = i32x4.const(1, 1, 1, 1)
let scale = f32x4.const(0.5, 0.5, 2, 2)

function bump(v: v128): v128 {
	return i32x4.add(v, ones)
}

// v128 stays inside the module: JS sees only the i32
export function any_positive(x: i32) {
	const v = bump(i32x4.splat(x))
	return v128.any_true(i32x4.gt_s(v, i32x4.const(0, 0, 0, 0)))
}

export function mixed(a: f32) {
	const wide = f32x4.mul(f32x4.splat(a), scale)
	return v128.any_true(f32x4.gt(wide, f32x4.const(1, 1, 1, 1)))
}

export function wide_lanes() {
	const v = i64x2.add(i64x2.const(10, 9007199254740993n), i64x2.const(-1, 1n))
	return v128.any_true(v128.xor(v, f64x2.const(1.5, -2)))
}

export function lane_swap(a: i32, b: i32) {
	const v = i32x4.replace_lane(i32x4.splat(a), 2, b)
	return i32.add(i32x4.extract_lane(v, 0), i32x4.extract_lane(v, 2))
}

export function float_lane(a: f64) {
	const v = f64x2.replace_lane(f64x2.splat(a), 1, f64.add(a, f64.const(1)))
	return f64.mul(f64x2.extract_lane(v, 1), f64x2.extract_lane(v, 0))
}

export function narrow_lanes(x: i32) {
	const v = i16x8.replace_lane(i16x8.splat(x), 3, i32.const(-2))
	return i32.add(i16x8.extract_lane_u(v, 3), i16x8.extract_lane_s(v, 0))
}

export function reversed() {
	const v = i8x16.const(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255)
	const r = i8x16.shuffle(v, v, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0)
	return i32.add(i8x16.extract_lane_u(r, 0), i8x16.extract_lane_s(r, 0))
}

// 200 + 100 saturates to 255, and wraps to 44
export function saturate() {
	const a = i8x16.splat(i32.const(200))
	const b = i8x16.splat(i32.const(100))
	const sat = i8x16.extract_lane_u(i8x16.add_sat_u(a, b), 0)
	return i32.add(sat, i32.mul(i8x16.extract_lane_u(i8x16.add(a, b), 0), i32.const(1000)))
}

// -1 is the largest unsigned value
export function minimums() {
	const a = i32x4.splat(i32.const(-1))
	const b = i32x4.splat(i32.const(1))
	const unsigned = i32x4.extract_lane(i32x4.min_u(a, b), 0)
	return i32.add(i32.mul(unsigned, i32.const(1000)), i32x4.extract_lane(i32x4.min_s(a, b), 0))
}

export function shifts(x: i32) {
	const v = i32x4.splat(x)
	return i32.add(
		i32x4.extract_lane(i32x4.shr_u(v, i32.const(4)), 0),
		i32x4.extract_lane(i32x4.shr_s(v, i32.const(4)), 0),
	)
}

export function masks() {
	const signs = i8x16.const(-1, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
	const every = v128.any_true(signs)
	const bits = i8x16.bitmask(signs)
	const all = i32x4.all_true(i32x4.splat(i32.const(3)))
	const none = i32x4.all_true(i32x4.const(1, 0, 1, 1))
	return i32.add(
		i32.mul(bits, i32.const(100)),
		i32.add(i32.mul(all, i32.const(10)), i32.add(none, every)),
	)
}

export function rounding() {
	const nearest = f64x2.extract_lane(f64x2.nearest(f64x2.splat(f64.const(2.5))), 0)
	const larger = f64x2.extract_lane(f64x2.max(f64x2.const(1, 5), f64x2.const(3, 2)), 1)
	const root = f32x4.extract_lane(f32x4.sqrt(f32x4.splat(f32.const(16))), 0)
	return f64.add(f64.add(nearest, larger), f64.promote_f32(root))
}

export function conversions() {
	const huge = i32x4.trunc_sat_f32x4_s(f32x4.splat(f32.const(1e10)))
	const negative = i32x4.trunc_sat_f32x4_s(f32x4.splat(f32.const(-3.9)))
	const unsigned = f32x4.convert_i32x4_u(i32x4.splat(i32.const(7)))
	return i32.add(
		i32.add(i32x4.extract_lane(huge, 0), i32x4.extract_lane(negative, 1)),
		i32.trunc_f32_s(f32x4.extract_lane(unsigned, 2)),
	)
}

export function widening() {
	const extended = i16x8.extend_low_i8x16_s(i8x16.splat(i32.const(-2)))
	const dot = i32x4.dot_i16x8_s(i16x8.splat(i32.const(3)), i16x8.splat(i32.const(4)))
	const product = i16x8.extmul_low_i8x16_u(i8x16.splat(i32.const(200)), i8x16.splat(i32.const(200)))
	return i32.add(
		i32.add(i16x8.extract_lane_s(extended, 0), i32x4.extract_lane(dot, 0)),
		i16x8.extract_lane_u(product, 0),
	)
}

export function narrowed() {
	const n = i8x16.narrow_i16x8_s(i16x8.splat(i32.const(300)), i16x8.splat(i32.const(-300)))
	return i32.add(i8x16.extract_lane_s(n, 0), i8x16.extract_lane_s(n, 8))
}

// lane 2 asks for an index past the end, which gives 0
export function swizzled() {
	const v = i8x16.const(10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25)
	const pick = i8x16.const(3, 0, 99, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
	const r = i8x16.swizzle(v, pick)
	return i32.add(
		i32.add(i8x16.extract_lane_u(r, 0), i32.mul(i8x16.extract_lane_u(r, 1), i32.const(1000))),
		i32.mul(i8x16.extract_lane_u(r, 2), i32.const(100)),
	)
}

export function popcount() {
	return i8x16.extract_lane_u(i8x16.popcnt(i8x16.splat(i32.const(11))), 7)
}

export function absolute() {
	return i64x2.extract_lane(i64x2.abs(i64x2.splat(i64.const(-5))), 1)
}
