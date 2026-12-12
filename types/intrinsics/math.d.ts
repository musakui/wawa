declare namespace Instructions {
	namespace i32 {
		function add(a: i32, b: i32): i32
		function sub(a: i32, b: i32): i32
		function mul(a: i32, b: i32): i32
		function div_s(a: i32, b: i32): i32
		function div_u(a: i32, b: i32): i32
		function rem_s(a: i32, b: i32): i32
		function rem_u(a: i32, b: i32): i32
	}

	namespace i64 {
		function add(a: i64, b: i64): i64
		function sub(a: i64, b: i64): i64
		function mul(a: i64, b: i64): i64
		function div_s(a: i64, b: i64): i64
		function div_u(a: i64, b: i64): i64
		function rem_s(a: i64, b: i64): i64
		function rem_u(a: i64, b: i64): i64
	}

	namespace f32 {
		function add(a: f32, b: f32): f32
		function sub(a: f32, b: f32): f32
		function mul(a: f32, b: f32): f32
		function div(a: f32, b: f32): f32

		function abs(a: f32): f32
		function neg(a: f32): f32
		function ceil(a: f32): f32
		function floor(a: f32): f32
		function trunc(a: f32): f32
		function nearest(a: f32): f32
		function sqrt(a: f32): f32

		function min(a: f32, b: f32): f32
		function max(a: f32, b: f32): f32
		function copysign(a: f32, b: f32): f32
	}

	namespace f64 {
		function add(a: f64, b: f64): f64
		function sub(a: f64, b: f64): f64
		function mul(a: f64, b: f64): f64
		function div(a: f64, b: f64): f64

		function abs(a: f64): f64
		function neg(a: f64): f64
		function ceil(a: f64): f64
		function floor(a: f64): f64
		function trunc(a: f64): f64
		function nearest(a: f64): f64
		function sqrt(a: f64): f64

		function min(a: f64, b: f64): f64
		function max(a: f64, b: f64): f64
		function copysign(a: f64, b: f64): f64
	}
}
