declare namespace Instructions {
	namespace i32 {
		function clz(a: i32): i32
		function ctz(a: i32): i32
		function popcnt(a: i32): i32

		function and(a: i32, b: i32): i32
		function or(a: i32, b: i32): i32
		function xor(a: i32, b: i32): i32

		function shl(a: i32, b: i32): i32
		function shr_s(a: i32, b: i32): i32
		function shr_u(a: i32, b: i32): i32
		function rotl(a: i32, b: i32): i32
		function rotr(a: i32, b: i32): i32
	}

	namespace i64 {
		function clz(a: i64): i64
		function ctz(a: i64): i64
		function popcnt(a: i64): i64

		function and(a: i64, b: i64): i64
		function or(a: i64, b: i64): i64
		function xor(a: i64, b: i64): i64

		function shl(a: i64, b: i64): i64
		function shr_s(a: i64, b: i64): i64
		function shr_u(a: i64, b: i64): i64
		function rotl(a: i64, b: i64): i64
		function rotr(a: i64, b: i64): i64
	}
}
