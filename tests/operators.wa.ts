// Comparisons, `!` and `?:` are read as conditions and expressions, and are not values: the result of
// `a < b` is a `boolean` to TypeScript, which is not a WASM type.

// test: countdown(3) => 3
// test: countdown(0) => 0
export function countdown(n: i32) {
	let steps = i32.const(0)
	while (n > i32.const(0)) {
		n = i32.sub(n, i32.const(1))
		steps = i32.add(steps, i32.const(1))
	}
	return steps
}

// test: order(1n, 2n) => -1
// test: order(2n, 2n) => 0
// test: order(3n, 2n) => 1
export function order(a: i64, b: i64) {
	if (a === b) {
		return i32.const(0)
	}
	if (a < b) {
		return i32.const(-1)
	}
	return i32.const(1)
}

// test: nearer(1, 2) => 1
// test: nearer(2, 2) => 1
// test: nearer(3, 2) => 0
export function nearer(x: f64, y: f64) {
	if (x <= y) {
		return i32.const(1)
	}
	return i32.const(0)
}

// test: isZero(0) => 1
// test: isZero(5) => 0
export function isZero(n: i32) {
	if (!n) {
		return i32.const(1)
	}
	return i32.const(0)
}

// `!` of an `i64` is `i64.eqz`
// test: isZero64(0n) => 1
// test: isZero64(5n) => 0
// wat: /i64\.eqz/
export function isZero64(n: i64) {
	if (!n) {
		return i32.const(1)
	}
	return i32.const(0)
}

// `!` of a comparison is `eqz` of it, because it is not `>=` when a float is NaN
// test: notBelow(1, 2) => 0
// test: notBelow(2, 1) => 1
// test: notBelow(NaN, 1) => 1
// wat: /i32\.eqz \(f64\.lt/
export function notBelow(x: f64, y: f64) {
	if (!(x < y)) {
		return i32.const(1)
	}
	return i32.const(0)
}

// test: max(3, 9) => 9
// test: max(9, 3) => 9
// wat: /\(if \(result i32\)/
export function max(a: i32, b: i32) {
	return a > b ? a : b
}

// test: smaller(1.5, 2.5) => 1.5
export function smaller(x: f64, y: f64) {
	return x < y ? x : y
}

// a conditional is an expression, so it nests and can be an operand
// test: sign(-7) => -1
// test: sign(0) => 0
// test: sign(7) => 1
export function sign(n: i32) {
	return n < i32.const(0) ? i32.const(-1) : n > i32.const(0) ? i32.const(1) : i32.const(0)
}

// test: absolute(-4) => 4
// test: absolute(4) => 4
export function absolute(n: i32) {
	return i32.mul(n < i32.const(0) ? i32.const(-1) : i32.const(1), n)
}
