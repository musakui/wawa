declare namespace Instructions {
	namespace i32 {
		function eqz(a: i32): i32
		function eq(a: i32, b: i32): i32
		function ne(a: i32, b: i32): i32
		function lt_s(a: i32, b: i32): i32
		function lt_u(a: i32, b: i32): i32
		function gt_s(a: i32, b: i32): i32
		function gt_u(a: i32, b: i32): i32
		function le_s(a: i32, b: i32): i32
		function le_u(a: i32, b: i32): i32
		function ge_s(a: i32, b: i32): i32
		function ge_u(a: i32, b: i32): i32
	}

	namespace i64 {
		function eqz(a: i64): i32
		function eq(a: i64, b: i64): i32
		function ne(a: i64, b: i64): i32
		function lt_s(a: i64, b: i64): i32
		function lt_u(a: i64, b: i64): i32
		function gt_s(a: i64, b: i64): i32
		function gt_u(a: i64, b: i64): i32
		function le_s(a: i64, b: i64): i32
		function le_u(a: i64, b: i64): i32
		function ge_s(a: i64, b: i64): i32
		function ge_u(a: i64, b: i64): i32
	}

	namespace f32 {
		function eq(a: f32, b: f32): i32
		function ne(a: f32, b: f32): i32
		function lt(a: f32, b: f32): i32
		function gt(a: f32, b: f32): i32
		function le(a: f32, b: f32): i32
		function ge(a: f32, b: f32): i32
	}

	namespace f64 {
		function eq(a: f64, b: f64): i32
		function ne(a: f64, b: f64): i32
		function lt(a: f64, b: f64): i32
		function gt(a: f64, b: f64): i32
		function le(a: f64, b: f64): i32
		function ge(a: f64, b: f64): i32
	}
}
