declare namespace Instructions {
	/** Two 64-bit integer lanes */
	namespace i64x2 {
		function of(a: Integer | bigint, b: Integer | bigint): v128

		function splat(a: i64): v128
		function extract_lane(a: v128, lane: Lane2): i64
		function replace_lane(a: v128, lane: Lane2, value: i64): v128

		function mul(a: v128, b: v128): v128

		function extend_low_i32x4_s(a: v128): v128
		function extend_low_i32x4_u(a: v128): v128
		function extend_high_i32x4_s(a: v128): v128
		function extend_high_i32x4_u(a: v128): v128
		function extmul_low_i32x4_s(a: v128, b: v128): v128
		function extmul_low_i32x4_u(a: v128, b: v128): v128
		function extmul_high_i32x4_s(a: v128, b: v128): v128
		function extmul_high_i32x4_u(a: v128, b: v128): v128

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
	}
}

import i64x2 = Instructions.i64x2
