// wat: /\(func \$fact[^]*?\(call \$fact/
function fact(n: i32): i32 {
	if (i32.le_s(n, i32.const(1))) {
		return i32.const(1)
	}
	return i32.mul(n, fact(i32.sub(n, i32.const(1))))
}

// test: factorial(0) => 1
// test: factorial(5) => 120
// test: factorial(10) => 3628800
export function factorial(n: i32) {
	return fact(n)
}

// two calls to itself in one expression
// test: fib(0) => 0
// test: fib(1) => 1
// test: fib(15) => 610
export function fib(n: i32): i32 {
	if (i32.lt_s(n, i32.const(2))) {
		return n
	}
	return i32.add(fib(i32.sub(n, i32.const(1))), fib(i32.sub(n, i32.const(2))))
}

// a function that calls one declared after it, which calls back
function isEven(n: i32): i32 {
	if (i32.eqz(n)) {
		return i32.const(1)
	}
	return isOdd(i32.sub(n, i32.const(1)))
}

function isOdd(n: i32): i32 {
	if (i32.eqz(n)) {
		return i32.const(0)
	}
	return isEven(i32.sub(n, i32.const(1)))
}

// test: even(10) => 1
// test: even(7) => 0
export function even(n: i32) {
	return isEven(n)
}

// recursion deep enough to need a stack of its own
// test: depth(10000) => 10000
export function depth(n: i32): i32 {
	if (i32.eqz(n)) {
		return n
	}
	return i32.add(i32.const(1), depth(i32.sub(n, i32.const(1))))
}

// with nothing to stop it, the engine stops it
// test: runaway(1) throws RangeError
export function runaway(n: i32): i32 {
	return runaway(i32.add(n, i32.const(1)))
}
