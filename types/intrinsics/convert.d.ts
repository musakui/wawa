declare namespace Instructions {
	namespace i32 {
		function wrap_i64(a: i64): i32
		function extend8_s(a: i32): i32
		function extend16_s(a: i32): i32
		function trunc_f32_s(a: f32): i32
		function trunc_f32_u(a: f32): i32
		function trunc_f64_s(a: f64): i32
		function trunc_f64_u(a: f64): i32
		function trunc_sat_f32_s(a: f32): i32
		function trunc_sat_f32_u(a: f32): i32
		function trunc_sat_f64_s(a: f64): i32
		function trunc_sat_f64_u(a: f64): i32
		function reinterpret_f32(a: f32): i32
	}

	namespace i64 {
		function extend8_s(a: i64): i64
		function extend16_s(a: i64): i64
		function extend32_s(a: i64): i64
		function extend_i32_s(a: i32): i64
		function extend_i32_u(a: i32): i64
		function trunc_f32_s(a: f32): i64
		function trunc_f32_u(a: f32): i64
		function trunc_f64_s(a: f64): i64
		function trunc_f64_u(a: f64): i64
		function trunc_sat_f32_s(a: f32): i64
		function trunc_sat_f32_u(a: f32): i64
		function trunc_sat_f64_s(a: f64): i64
		function trunc_sat_f64_u(a: f64): i64
		function reinterpret_f64(a: f64): i64
	}

	namespace f32 {
		function demote_f64(a: f64): f32
		function convert_i32_s(a: i32): f32
		function convert_i32_u(a: i32): f32
		function convert_i64_s(a: i64): f32
		function convert_i64_u(a: i64): f32
		function reinterpret_i32(a: i32): f32
	}

	namespace f64 {
		function promote_f32(a: f32): f64
		function convert_i32_s(a: i32): f64
		function convert_i32_u(a: i32): f64
		function convert_i64_s(a: i64): f64
		function convert_i64_u(a: i64): f64
		function reinterpret_i64(a: i64): f64
	}
}
