// needs: function-values
// Run by `function-refs.test.js`, which hands in functions from `function-exports.wa.ts`, since
// only a WASM function of the right type can be given where a function value or a `funcref` is
// wanted.

// wat: /\(import "env" "pick" \(func \$pick \(result \(ref \$fn\.i32\.to\.i32\)\)\)\)/
// wat: /\(import "env" "call" \(func \$call \(param \(ref \$fn\.i32\.to\.i32\)\) \(param i32\) \(result i32\)\)\)/
// wat: /\(ref\.cast \(ref \$fn\.i32\.to\.i32\) \(call \$fetchDouble\)\)/
declare function pick(): (x: i32) => i32
declare function call(f: (x: i32) => i32, v: i32): i32
declare function fetchDouble(): funcref
declare function fetchOther(): funcref

function double(x: i32) {
	return i32.mul(x, i32.const(2))
}

// a function value that the host gave is one that WASM can call, and can give back
export function across(v: i32) {
	return call(pick(), v)
}

// and so is one of this file
export function given(v: i32) {
	return call(double, v)
}

// a `funcref` is a function of a type once it is cast to it, and is called as one
export function cast(v: i32) {
	const f = ref.cast<(x: i32) => i32>(fetchDouble())
	return f(v)
}

// a function of another type is not one, which a cast traps on and a test tells
export function castWrong() {
	const f = ref.cast<(x: i32) => i32>(fetchOther())
	return f(i32.const(1))
}

export function testRight() {
	return ref.test<(x: i32) => i32>(fetchDouble())
}

export function testWrong() {
	return ref.test<(x: i32) => i32>(fetchOther())
}

// a function value of this file is a `funcref` with no host in between
export function here() {
	return ref.test<(x: i32) => i32>(funcref.from(double))
}

// and `null` is none
export function none() {
	const f: funcref | null = null
	return ref.test<(x: i32) => i32>(f)
}
