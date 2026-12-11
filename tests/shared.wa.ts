export function double(x: i32) {
	return i32.mul(x, i32.const(2))
}

export function triple(x: i32) {
	return i32.mul(x, i32.const(3))
}

// v128 is fine between two WASM modules, which is all a call from another file is
export function add_lanes(a: v128, b: v128): v128 {
	return i32x4.add(a, b)
}
