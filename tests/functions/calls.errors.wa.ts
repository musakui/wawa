declare namespace Host {
	function ping(x: i32): void
	function sin(x: f64): f64
	let nope: i32 // error: may only contain function declarations
}

namespace NotDeclared {} // error: only `declare namespace

function helper(a: i32) {
	return a
}

export function calls(a: i32, x: f64) {
	helper(a)
	Host.ping(a)
	const s = Host.sin(x)
	const f = helper
	f(a)
	const g = i32.add // error: intrinsics can only be called directly
	const h = i32 // error: intrinsics can only be called directly
	const k = i32.add.call // error: unsupported syntax: property access
	helper?.(a) // error: optional chaining
	const m = Host.ping(a) // error: a void call has no value
	return a
}
