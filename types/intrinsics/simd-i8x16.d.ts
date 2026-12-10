declare namespace Instructions {
	/** Sixteen 8-bit integer lanes. A lane is an `i32`, narrowed on replace and extended on extract. */
	namespace i8x16 {
		function of(
			a: Integer,
			b: Integer,
			c: Integer,
			d: Integer,
			e: Integer,
			f: Integer,
			g: Integer,
			h: Integer,
			i: Integer,
			j: Integer,
			k: Integer,
			l: Integer,
			m: Integer,
			n: Integer,
			o: Integer,
			p: Integer,
		): v128

		function splat(a: i32): v128
		function extract_lane_s(a: v128, lane: Lane16): i32
		function extract_lane_u(a: v128, lane: Lane16): i32
		function replace_lane(a: v128, lane: Lane16, value: i32): v128
		/** Pick 16 lanes from the two inputs. The lanes must be literals. */
		function shuffle(
			a: v128,
			b: v128,
			l0: Lane32,
			l1: Lane32,
			l2: Lane32,
			l3: Lane32,
			l4: Lane32,
			l5: Lane32,
			l6: Lane32,
			l7: Lane32,
			l8: Lane32,
			l9: Lane32,
			lA: Lane32,
			lB: Lane32,
			lC: Lane32,
			lD: Lane32,
			lE: Lane32,
			lF: Lane32,
		): v128
		/**
		 * Pick each lane of `a` by the index in the matching lane of `indexes`, or 0 if it is 16 or
		 * more
		 */
		function swizzle(a: v128, indexes: v128): v128

		/** The number of set bits in each lane */
		function popcnt(a: v128): v128
		/** Narrow two `i16x8` vectors to one, saturating each lane */
		function narrow_i16x8_s(a: v128, b: v128): v128
		function narrow_i16x8_u(a: v128, b: v128): v128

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

import i8x16 = Instructions.i8x16
