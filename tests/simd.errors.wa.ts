function constants() {
	const ok1 = i32x4.of(1, -2, 0xff, 2147483647)
	const bad1 = i32x4.of(1, 2, 3, 2147483648) // error: out of range for i32
	const bad2 = i32x4.of(1, 2.5, 3, 4) // error: 2.5 is not an integer
}

function internal(a: v128, b: v128): v128 {
	return i32x4.add(a, b)
}

export function lanes(n: i32) {
	const v = i32x4.splat(n)
	if (i32x4.splat(n)) {
		// error: condition must be i32, got v128
		return n
	}
	return v128.any_true(internal(v, v))
}

function narrowConstants() {
	const narrow1 = i8x16.of(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255)
	const narrow2 = i8x16.of(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 256) // error: out of range for i8x16
	const narrow3 = i16x8.of(-32768, 1, 2, 3, 4, 5, 6, 65536) // error: out of range for i16x8
}

function lanesOf(v: v128, n: i32) {
	const ok = i32x4.extract_lane(v, 3)
	const shared = i16x8.add(v, v)
	return ok
}

// a lane shape namespaces instructions on v128, and is neither a value nor a type
function shapeAsValue(v: v128) {
	const a = i32x4 // error: intrinsics can only be called directly
	const b: i32x4 = v // error: is not a WASM type
	const c = i32x4.of // error: intrinsics can only be called directly
	return v
}

function shapeAsParam(v: i32x4) {
	// error: is not a WASM type
	return i32.const(0)
}

function shapeAsResult(v: v128): i32x4 {
	// error: is not a WASM type
	return v
}
