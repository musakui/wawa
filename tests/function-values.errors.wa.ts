// needs: function-values, tuples
declare function log(x: i32): void
declare namespace Host {
	function sin(x: f64): f64
}

function pair(): [i32, i32] {
	return [i32.const(1), i32.const(2)]
}

function intrinsic() {
	const f = i32.add // error: intrinsics can only be called directly
	return i32.const(0)
}

// imports are functions like any other
export function imported(x: f64) {
	const f = Host.sin
	const g = log
	g(i32.const(1))
	return f(x)
}

export function notAFunction(x: i32) {
	return x(i32.const(1)) // error: only intrinsics and functions can be called
}

// a tuple is only destructured, returned or dropped, through a value as it is through a name
export function tupleValue() {
	const f = pair
	const v = f() // error: a tuple is not a value
	return i32.const(0)
}

// a tuple that is not two or more required elements of WASM values is not a result
export function oneElement(f: () => [i32]) {} // error: is not a WASM type
export function optionalElement(f: () => [i32, i32?]) {} // error: is not a WASM type
export function restElement(f: () => [i32, ...i32[]]) {} // error: is not a WASM type
export function nonWasmElement(f: () => [i32, string]) {} // error: is not a WASM type

// a function is not made where it is used
export function lambda() {
	const f = (x: i32) => x // error: unsupported syntax
	return i32.const(0)
}

// a looser function type is assignable in TypeScript, but is a different type in WASM
function runVoid(f: () => void) {
	f()
}

function one() {
	return i32.const(1)
}

export function looserResult() {
	runVoid(one) // error: type mismatch
}

// a function type that mentions itself, directly or through another, is not a WASM type
type Cyclic = (f: Cyclic) => i32
type Ping = (pong: Pong) => i32
type Pong = (ping: Ping) => i32

export function cyclic(f: Cyclic) {} // error: is not a WASM type
export function pingPong(p: Ping) {} // error: is not a WASM type
