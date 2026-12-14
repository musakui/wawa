// the other file that `across-files.wa.ts` takes a tuple from
export function divmod(a: i32, b: i32): [i32, i32] {
	return [i32.div_s(a, b), i32.rem_s(a, b)]
}

// v128 is fine between two WASM modules, which is all a call from another file is
export function add_sub(a: v128, b: v128): [v128, v128] {
	return [i32x4.add(a, b), i32x4.sub(a, b)]
}
