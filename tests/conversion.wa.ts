// 2.5 rounds to even, then 5, then the square root of 16
// test: rounding() => 2 + 5 + 4
export function rounding() {
	const nearest = f64x2.extract_lane(f64x2.nearest(f64x2.splat(f64.const(2.5))), 0)
	const larger = f64x2.extract_lane(f64x2.max(f64x2.of(1, 5), f64x2.of(3, 2)), 1)
	const root = f32x4.extract_lane(f32x4.sqrt(f32x4.splat(f32.const(16))), 0)
	return f64.add(f64.add(nearest, larger), f64.promote_f32(root))
}

// 1e10 saturates, -3.9 truncates towards zero, and 7 converts exactly. The sum wraps in an i32.
// test: conversions() => (2147483647 + -3 + 7) | 0
export function conversions() {
	const huge = i32x4.trunc_sat_f32x4_s(f32x4.splat(f32.const(1e10)))
	const negative = i32x4.trunc_sat_f32x4_s(f32x4.splat(f32.const(-3.9)))
	const unsigned = f32x4.convert_i32x4_u(i32x4.splat(i32.const(7)))
	return i32.add(
		i32.add(i32x4.extract_lane(huge, 0), i32x4.extract_lane(negative, 1)),
		i32.trunc_f32_s(f32x4.extract_lane(unsigned, 2)),
	)
}
