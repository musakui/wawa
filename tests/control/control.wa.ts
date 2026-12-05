const LIMIT = i32.const(100)
let calls = i32.const(0)

declare namespace Host {
	function sin(x: f64): f64
}

declare function log(value: i32): void

export function factorial(n: i32) {
	let result = i32.const(1)

	while (i32.gt_s(n, i32.const(1))) {
		result = i32.mul(result, n)
		n = i32.sub(n, i32.const(1))
	}

	return result
}

export function sum(n: i32) {
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		if (i32.eq(i, LIMIT)) {
			break
		} else {
			total = i32.add(total, i)
		}
	}
	return total
}

export function wave(x: f64) {
	log(i32.const(1))
	return Host.sin(x)
}

export function countdown(n: i32) {
	let steps = i32.const(0)
	while (n > i32.const(0)) {
		n = i32.sub(n, i32.const(1))
		steps = i32.add(steps, i32.const(1))
	}
	return steps
}

export function order(a: i64, b: i64) {
	if (a === b) {
		return i32.const(0)
	}
	if (a < b) {
		return i32.const(-1)
	}
	return i32.const(1)
}

export function nearer(x: f64, y: f64) {
	if (x <= y) {
		return i32.const(1)
	}
	return i32.const(0)
}

export function isZero(n: i32) {
	if (!n) {
		return i32.const(1)
	}
	return i32.const(0)
}

export function isZero64(n: i64) {
	if (!n) {
		return i32.const(1)
	}
	return i32.const(0)
}

export function max(a: i32, b: i32) {
	return a > b ? a : b
}

export function smaller(x: f64, y: f64) {
	return x < y ? x : y
}

// a conditional is an expression, so it nests and can be an operand
export function sign(n: i32) {
	return n < i32.const(0) ? i32.const(-1) : n > i32.const(0) ? i32.const(1) : i32.const(0)
}

export function absolute(n: i32) {
	return i32.mul(n < i32.const(0) ? i32.const(-1) : i32.const(1), n)
}

// `!` of a comparison is `eqz` of it, because it is not `>=` when a float is NaN
export function notBelow(x: f64, y: f64) {
	if (!(x < y)) {
		return i32.const(1)
	}
	return i32.const(0)
}
