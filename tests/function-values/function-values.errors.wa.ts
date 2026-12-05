declare function log(x: i32): void
declare namespace Host {
	function sin(x: f64): f64
}

function pair(): [i32, i32] {
	return [i32.const(1), i32.const(2)]
}

function plain(x: i32) {
	return x
}

export function exportedParam(f: (x: i32) => i32) {
	// error: GC references (structs) cannot cross the JS boundary
	return f(i32.const(1))
}

export function exportedResult() {
	// error: GC references (structs) cannot cross the JS boundary
	return plain
}

function tupleResult() {
	const f = pair // error: cannot be used as a value
	return i32.const(0)
}

function notWasm(f: (x: number) => i32) {
	// error: is not a WASM type
	return i32.const(0)
}

function intrinsic() {
	const f = i32.add // error: intrinsics can only be called directly
	return i32.const(0)
}

// imports are functions like any other
function imported(x: f64) {
	const f = Host.sin
	const g = log
	g(i32.const(1))
	return f(x)
}

function notAFunction(x: i32) {
	return x(i32.const(1)) // error: only intrinsics, declared functions and function values can be called
}
