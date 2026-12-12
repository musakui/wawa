declare namespace Instructions {
	/** Eight 16-bit integer lanes. A lane is an `i32`, narrowed on replace and extended on extract. */
	namespace i16x8 {
		function of(
			a: Integer,
			b: Integer,
			c: Integer,
			d: Integer,
			e: Integer,
			f: Integer,
			g: Integer,
			h: Integer,
		): v128

		function splat(a: i32): v128
		function extract_lane_s(a: v128, lane: Lane8): i32
		function extract_lane_u(a: v128, lane: Lane8): i32
		function replace_lane(a: v128, lane: Lane8, value: i32): v128

		function mul(a: v128, b: v128): v128
		/** The Q15 fixed-point product, rounded and saturated */
		function q15mulr_sat_s(a: v128, b: v128): v128

		/** Narrow two `i32x4` vectors to one, saturating each lane */
		function narrow_i32x4_s(a: v128, b: v128): v128
		function narrow_i32x4_u(a: v128, b: v128): v128
		/** Widen the low or high half of an `i8x16` */
		function extend_low_i8x16_s(a: v128): v128
		function extend_low_i8x16_u(a: v128): v128
		function extend_high_i8x16_s(a: v128): v128
		function extend_high_i8x16_u(a: v128): v128
		/** Multiply the low or high halves of two `i8x16` vectors, widening the result */
		function extmul_low_i8x16_s(a: v128, b: v128): v128
		function extmul_low_i8x16_u(a: v128, b: v128): v128
		function extmul_high_i8x16_s(a: v128, b: v128): v128
		function extmul_high_i8x16_u(a: v128, b: v128): v128
		/** Add adjacent pairs of an `i8x16`, widening the result */
		function extadd_pairwise_i8x16_s(a: v128): v128
		function extadd_pairwise_i8x16_u(a: v128): v128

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

		// the narrow integer shapes
		function add_sat_s(a: v128, b: v128): v128
		function add_sat_u(a: v128, b: v128): v128
		function sub_sat_s(a: v128, b: v128): v128
		function sub_sat_u(a: v128, b: v128): v128
		/** The rounding average of the unsigned lanes */
		function avgr_u(a: v128, b: v128): v128
	}
}

import i16x8 = Instructions.i16x8
