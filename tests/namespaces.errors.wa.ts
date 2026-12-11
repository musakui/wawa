declare namespace Host {
	function ping(x: i32): void
	function sin(x: f64): f64
}

namespace NotDeclared {} // error: only `declare namespace

export function hostCalls(a: i32, x: f64) {
	Host.ping(a)
	const s = Host.sin(x)
	const m = Host.ping(a) // error: a void call has no value
	return a
}
