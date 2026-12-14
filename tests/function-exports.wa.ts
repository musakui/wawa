// needs: function-values
// A function value crosses the boundary as a typed reference, which JS holds as the function
// itself. What goes back in has to be an exported WASM function of the same type, so
// `function-refs.test.js` gives this file's functions to `function-refs.wa.ts`.

// wat: /\(func \$pick \(export "pick"\) \(result \(ref \$fn\.i32\.to\.i32\)\)/
// wat: /\(func \$call \(export "call"\) \(param \$f \(ref \$fn\.i32\.to\.i32\)\) \(param \$v i32\)/
function double(x: i32) {
	return i32.mul(x, i32.const(2))
}

function add(a: i32, b: i32) {
	return i32.add(a, b)
}

export function pick() {
	return double
}

export function call(f: (x: i32) => i32, v: i32) {
	return f(v)
}

// a function value as a `funcref`, which is what a host that does not know the type holds
export function pickAny() {
	return funcref.from(double)
}

export function pickOther() {
	return funcref.from(add)
}

// JS has no way to make a WASM function, so the host passes back only what it was given
// test: call(null, 1) throws TypeError
// test: call((x) => x, 1) throws TypeError
