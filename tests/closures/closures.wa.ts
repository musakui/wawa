// A pair of closures made together, which share what they captured
class Pair extends Struct<{ readonly inc: () => void; readonly get: () => i32 }> {}

function apply(f: (x: i32) => i32, v: i32) {
	return f(v)
}

// a captured value is copied into the closure
function makeAdder(n: i32) {
	return (x: i32) => i32.add(x, n)
}

export function adder(n: i32, x: i32) {
	return makeAdder(n)(x)
}

// a closure made in the call
export function scaled(k: i32, v: i32) {
	return apply((x) => i32.mul(x, k), v)
}

// a captured variable that is assigned lives in a box, which the closure shares
function makeCounter() {
	let count = i32.const(0)
	return () => {
		count = i32.add(count, i32.const(1))
		return count
	}
}

// each closure made has state of its own
export function independent() {
	const a = makeCounter()
	const b = makeCounter()
	a()
	a()
	return i32.add(i32.mul(a(), i32.const(100)), b())
}

function makePair() {
	let n = i32.const(0)
	return new Pair({
		inc: () => {
			n = i32.add(n, i32.const(1))
		},
		get: () => n,
	})
}

export function shared(times: i32) {
	const p = makePair()
	for (let i = i32.const(0); i32.lt_s(i, times); i = i32.add(i, i32.const(1))) {
		p.inc()
	}
	return p.get()
}

// the enclosing function sees what its closure did to a variable
export function afterwards() {
	let total = i32.const(1)
	const double = () => {
		total = i32.mul(total, i32.const(2))
	}
	double()
	double()
	double()
	return total
}

// a parameter that is assigned and captured is boxed as well
export function parameter(x: i32) {
	const read = () => x
	x = i32.add(x, i32.const(10))
	return read()
}

// a closure inside a closure captures through the one between
function makeSum(a: i32) {
	return (b: i32) => (c: i32) => i32.add(i32.add(a, b), c)
}

export function nestedSum(a: i32, b: i32, c: i32) {
	return makeSum(a)(b)(c)
}

// a function expression is the same as an arrow
export function expression(v: i32) {
	const f = function (x: i32) {
		return i32.add(x, v)
	}
	return f(i32.const(1))
}
