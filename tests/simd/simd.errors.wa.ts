const ok1 = i32x4.const(1, -2, 0xff, 2147483647)
const ok2 = i64x2.const(1, 9007199254740993n)
const ok3 = f32x4.const(0.5, 1, -2.5, 3)
let ok4 = f64x2.const(1, 2)

const bad1 = i32x4.const(1, 2, 3, 2147483648) // error: out of range for i32
const bad2 = i32x4.const(1, 2.5, 3, 4) // error: 2.5 is not an integer
const bad3 = i32x4.const(1, 2, 3, 4n) // error: needs a number literal, not a bigint
const bad4 = i64x2.const(1, 9007199254740993) // error: use a bigint literal
const bad5 = f64x2.const(1, 2n) // error: needs a number literal, not a bigint

function internal(a: v128, b: v128): v128 {
	return i32x4.add(a, b)
}

export function lanes(n: i32) {
	const a = i32x4.const(1, n, 3, 4) // error: needs a numeric literal
	const v = i32x4.splat(n)
	const w = v + v // error: unsupported operator '+'
	if (i32x4.splat(n)) {
		// error: condition must be i32, got v128
		return n
	}
	return v128.any_true(internal(a, v))
}

export function exportedParam(a: v128) {
	// error: cannot cross the JS boundary
	return i32.const(1)
}

export function exportedResult() {
	// error: cannot cross the JS boundary
	return i32x4.const(1, 2, 3, 4)
}

export function exportedAnnotated(): v128 {
	// error: cannot cross the JS boundary
	return i32x4.const(1, 2, 3, 4)
}

export const shared = i32x4.const(0, 0, 0, 0) // error: cannot cross the JS boundary

declare function importedResult(a: i32): v128 // error: cannot cross the JS boundary

declare namespace Host {
	function f(a: v128): i32 // error: cannot cross the JS boundary
}

const narrow1 = i8x16.const(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255)
const narrow2 = i8x16.const(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 256) // error: out of range for i8x16
const narrow3 = i16x8.const(-32768, 1, 2, 3, 4, 5, 6, 65536) // error: out of range for i16x8

function lanesOf(v: v128, n: i32) {
	const ok = i32x4.extract_lane(v, 3)
	const dynamic = i32x4.extract_lane(v, n) // error: must be an integer literal
	const big = i32x4.extract_lane(v, 4) // ts: out of range for the lane
	const negative = i32x4.extract_lane(v, -1) // ts: out of range for the lane
	const fractional = i32x4.extract_lane(v, 1.5) // error: integer literal
	const replaced = i32x4.replace_lane(v, 5, n) // ts: out of range for the lane
	const swapped = i8x16.shuffle(v, v, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, n) // error: integer literal
	const tall = i8x16.shuffle(v, v, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 32) // ts: out of range for the lane
	const inherited = i16x8.mul(v, v)
	const base = IntLanes.add(v, v) // error: unknown intrinsic
	const noMul = i8x16.mul(v, v) // error: only intrinsics, declared functions and function values
	return ok
}
