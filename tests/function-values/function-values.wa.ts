class Counter extends Struct<{ n: i32 }> {}
// a function can be stored in a field, and called from there
class Op extends Struct<{ readonly run: (a: i32, b: i32) => i32 }> {}

declare function host(x: i32): i32

function double(x: i32) {
	return i32.mul(x, i32.const(2))
}

function inc(x: i32) {
	return i32.add(x, i32.const(1))
}

function add(a: i32, b: i32) {
	return i32.add(a, b)
}

function mul(a: i32, b: i32) {
	return i32.mul(a, b)
}

function bump(c: Counter) {
	c.n = i32.add(c.n, i32.const(1))
}

function apply(f: (x: i32) => i32, v: i32) {
	return f(v)
}

function twice(f: (x: i32) => i32, v: i32) {
	return f(f(v))
}

function repeat(f: (c: Counter) => void, c: Counter, times: i32) {
	for (let i = i32.const(0); i32.lt_s(i, times); i = i32.add(i, i32.const(1))) {
		f(c)
	}
}

function pick(first: i32): (x: i32) => i32 {
	if (first) {
		return double
	}
	return inc
}

export function demo() {
	return apply(double, i32.const(21))
}

// an import is a function like any other
export function imported(v: i32) {
	return apply(host, v)
}

export function nested(v: i32) {
	return twice(double, v)
}

export function choose(first: i32, v: i32) {
	const f = pick(first)
	return f(v)
}

// the result of a call can be called
export function chained(first: i32, v: i32) {
	return pick(first)(v)
}

export function viaField(which: i32, a: i32, b: i32) {
	let op = new Op({ run: add })
	if (which) {
		op = new Op({ run: mul })
	}
	return op.run(a, b)
}

export function bumped(times: i32) {
	const c = new Counter({ n: i32.const(0) })
	repeat(bump, c, times)
	return c.n
}
