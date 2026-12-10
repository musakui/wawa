declare namespace Instructions {
	/** Two 64-bit float lanes */
	namespace f64x2 {
		function of(a: number, b: number): v128

		function splat(a: f64): v128
		function extract_lane(a: v128, lane: Lane2): f64
		function replace_lane(a: v128, lane: Lane2, value: f64): v128

		/** Convert the low two `i32x4` lanes, signed or unsigned */
		function convert_low_i32x4_s(a: v128): v128
		function convert_low_i32x4_u(a: v128): v128
		/** Convert the low two `f32x4` lanes */
		function promote_low_f32x4(a: v128): v128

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

import f64x2 = Instructions.f64x2
