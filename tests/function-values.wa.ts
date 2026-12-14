// needs: function-values, structs
// imports: { env: { host: (x) => x + 100 } }

// a function is a typed reference, so it is declared as the type and needs no wrapper
// wat: /\(type \$fn\.i32\.to\.i32 \(func \(param i32\) \(result i32\)\)\)/
// wat: /\(func \$double \(type \$fn\.i32\.to\.i32\)/
// wat: /\(elem declare func \$double \$inc/
// wat: /\(call_ref \$fn\.i32\.to\.i32 \(local\.get \$v\) \(local\.get \$f\)\)/
interface Counter extends Struct {
	n: i32
}
// a function can be stored in a field, and called from there
interface Op extends Struct {
	readonly run: (a: i32, b: i32) => i32
}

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
	struct.set(c, 'n', i32.add(struct.get(c, 'n'), i32.const(1)))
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

// test: demo() => 42
export function demo() {
	return apply(double, i32.const(21))
}

// an import is a function like any other
// test: imported(5) => 105
// wat: /\(import "env" "host" \(func \$host \(type \$fn\.i32\.to\.i32\)/
export function imported(v: i32) {
	return apply(host, v)
}

// test: nested(5) => 20
export function nested(v: i32) {
	return twice(double, v)
}

// test: choose(1, 10) => 20
// test: choose(0, 10) => 11
export function choose(first: i32, v: i32) {
	const f = pick(first)
	return f(v)
}

// the result of a call can be called
// test: chained(1, 7) => 14
// test: chained(0, 7) => 8
export function chained(first: i32, v: i32) {
	return pick(first)(v)
}

// test: viaField(0, 3, 4) => 7
// test: viaField(1, 3, 4) => 12
export function viaField(which: i32, a: i32, b: i32) {
	let op = Struct.create<Op>({ run: add })
	if (which) {
		op = Struct.create<Op>({ run: mul })
	}
	return struct.get(op, 'run')(a, b)
}

// a function type can be made of another, and is defined with it
// wat: /\(type \$fn\.<i32\.to\.i32>\.to\.i32 \(func \(param \(ref \$fn\.i32\.to\.i32\)\) \(result i32\)\)\)/
function callWithFive(f: (x: i32) => i32) {
	return f(i32.const(5))
}

function withDouble(g: (f: (x: i32) => i32) => i32) {
	return g(double)
}

// test: nestedType() => 10
export function nestedType() {
	return withDouble(callWithFive)
}

// a field that holds a function defines the type, even where nothing calls it
interface Handler extends Struct {
	readonly callback: () => i32
	readonly id: i32
}

// wat: /\(type \$fn\.to\.i32 \(func \(result i32\)\)\)/
export function handlerId(h: Handler) {
	return struct.get(h, 'id')
}

// test: bumped(6) => 6
export function bumped(times: i32) {
	const c = Struct.create<Counter>({ n: i32.const(0) })
	repeat(bump, c, times)
	return struct.get(c, 'n')
}
