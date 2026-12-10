declare namespace Instructions {
	/** Four 32-bit integer lanes */
	namespace i32x4 {
		function of(a: Integer, b: Integer, c: Integer, d: Integer): v128

		function splat(a: i32): v128
		function extract_lane(a: v128, lane: Lane4): i32
		function replace_lane(a: v128, lane: Lane4, value: i32): v128

		function mul(a: v128, b: v128): v128
		/** Multiply the `i16x8` lanes of both inputs and add adjacent products */
		function dot_i16x8_s(a: v128, b: v128): v128

		function extend_low_i16x8_s(a: v128): v128
		function extend_low_i16x8_u(a: v128): v128
		function extend_high_i16x8_s(a: v128): v128
		function extend_high_i16x8_u(a: v128): v128
		function extmul_low_i16x8_s(a: v128, b: v128): v128
		function extmul_low_i16x8_u(a: v128, b: v128): v128
		function extmul_high_i16x8_s(a: v128, b: v128): v128
		function extmul_high_i16x8_u(a: v128, b: v128): v128
		function extadd_pairwise_i16x8_s(a: v128): v128
		function extadd_pairwise_i16x8_u(a: v128): v128

		/** Convert `f32x4` lanes to integers, saturating, with NaN as 0 */
		function trunc_sat_f32x4_s(a: v128): v128
		function trunc_sat_f32x4_u(a: v128): v128
		/** Convert the two `f64x2` lanes to integers, saturating, with the upper two lanes set to 0 */
		function trunc_sat_f64x2_s_zero(a: v128): v128
		function trunc_sat_f64x2_u_zero(a: v128): v128

		// every integer shape
		function add(a: v128, b: v128): v128
		function sub(a: v128, b: v128): v128
		function abs(a: v128): v128
		function neg(a: v128): v128

		function eq(a: v128, b: v128): v128
		function ne(a: v128, b: v128): v128
		function lt_s(a: v128, b: v128): v128
		function gt_s(a: v128, b: v128): v128
		function le_s(a: v128, b: v128): v128
		function ge_s(a: v128, b: v128): v128

		/** Shift every lane left by `count`, which is taken modulo the lane width */
		function shl(a: v128, count: i32): v128
		function shr_s(a: v128, count: i32): v128
		function shr_u(a: v128, count: i32): v128

		/** 1 if every lane is nonzero */
		function all_true(a: v128): i32
		/** The sign bit of each lane, as the low bits of the result */
		function bitmask(a: v128): i32

		// every integer shape but `i64x2`
		function lt_u(a: v128, b: v128): v128
		function gt_u(a: v128, b: v128): v128
		function le_u(a: v128, b: v128): v128
		function ge_u(a: v128, b: v128): v128

		function min_s(a: v128, b: v128): v128
		function min_u(a: v128, b: v128): v128
		function max_s(a: v128, b: v128): v128
		function max_u(a: v128, b: v128): v128
	}
}

import i32x4 = Instructions.i32x4
