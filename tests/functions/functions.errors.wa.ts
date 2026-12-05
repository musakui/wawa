// oxfmt-ignore
export function notWasm(a: number) { // error: type 'number' is not a WASM type
	return i32.const(1)
}

// oxfmt-ignore
export function unannotated(a) { // error: parameter 'a' needs a type annotation
	return i32.const(1)
}

// oxfmt-ignore
export function defaults(a: i32 = i32.const(1)) { // error: rest, optional and default parameters
	return a
}

// oxfmt-ignore
export function optional(a?: i32) { // error: rest, optional and default parameters
	return i32.const(1)
}

// oxfmt-ignore
export function rest(...a: i32[]) { // error: rest, optional and default parameters
	return i32.const(1)
}

// oxfmt-ignore
export function mixed(a: i32, b: f32) { // error: same WASM type (found i32, f32)
	if (i32.eq(a, a)) {
		return a
	}
	return b
}

export async function asyncFn() {} // error: async functions

export function* generator() {} // error: generators

// oxfmt-ignore
export function generic<T>(a: i32) { // error: generic functions
	return a
}

export default function named() {} // error: default exports

// oxfmt-ignore
export function returnsNumber(): number { // error: return type 'number' is not a WASM type
	return i32.const(1) // ts: i32 is not assignable to number
}

declare function missingReturn(a: i32) // error: needs an explicit return type

declare function imported(a: i32): void
declare function importedValue(a: i32): i64

export function nested(a: i32) {
	function inner() {} // error: nested function declarations
	return a
}
