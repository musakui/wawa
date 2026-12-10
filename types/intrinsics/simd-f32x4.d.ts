declare namespace Instructions {
	/** Four 32-bit float lanes */
	namespace f32x4 {
		function of(a: number, b: number, c: number, d: number): v128

		function splat(a: f32): v128
		function extract_lane(a: v128, lane: Lane4): f32
		function replace_lane(a: v128, lane: Lane4, value: f32): v128

		/** Convert `i32x4` lanes, signed or unsigned */
		function convert_i32x4_s(a: v128): v128
		function convert_i32x4_u(a: v128): v128
		/** Convert the two `f64x2` lanes, with the upper two lanes set to 0 */
		function demote_f64x2_zero(a: v128): v128

		// every float shape
		function add(a: v128, b: v128): v128
		function sub(a: v128, b: v128): v128
		function mul(a: v128, b: v128): v128
		function div(a: v128, b: v128): v128
		function min(a: v128, b: v128): v128
		function max(a: v128, b: v128): v128
		/** Like `min` and `max`, but a pseudo-minimum, which is just `b < a ? b : a` */
		function pmin(a: v128, b: v128): v128
		function pmax(a: v128, b: v128): v128

		function abs(a: v128): v128
		function neg(a: v128): v128
		function sqrt(a: v128): v128
		function ceil(a: v128): v128
		function floor(a: v128): v128
		function trunc(a: v128): v128
		function nearest(a: v128): v128

		function eq(a: v128, b: v128): v128
		function ne(a: v128, b: v128): v128
		function lt(a: v128, b: v128): v128
		function gt(a: v128, b: v128): v128
		function le(a: v128, b: v128): v128
		function ge(a: v128, b: v128): v128
	}
}

import f32x4 = Instructions.f32x4
