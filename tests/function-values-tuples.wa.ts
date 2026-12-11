// needs: function-values, tuples

// a function type can give back a tuple, and `call_ref` gives back its results
// wat: /\(type \$fn\.i32\.i32\.to\.i32\.i32 \(func \(param i32\) \(param i32\) \(result i32 i32\)\)\)/
// wat: /\(call_ref \$fn\.i32\.i32\.to\.i32\.i32 \(local\.get \$a\) \(local\.get \$b\) \(local\.get \$f\)\)/
function divmod(a: i32, b: i32): [i32, i32] {
	return [i32.div_s(a, b), i32.rem_s(a, b)]
}

function swap(a: i32, b: i32): [i32, i32] {
	return [b, a]
}

function pick(first: i32): (a: i32, b: i32) => [i32, i32] {
	if (first) {
		return divmod
	}
	return swap
}

// the results of a call through a value are returned as they are
function forward(f: (a: i32, b: i32) => [i32, i32], a: i32, b: i32): [i32, i32] {
	return f(a, b)
}

// test: through(1, 47, 10) => [4, 7]
// test: through(0, 47, 10) => [10, 47]
export function through(first: i32, a: i32, b: i32): [i32, i32] {
	return forward(pick(first), a, b)
}

// test: destructured(47) => 4 + 7
export function destructured(x: i32) {
	const f = divmod
	const [q, r] = f(x, i32.const(10))
	return i32.add(q, r)
}

// a hole drops a result
// test: remainder(50) => 1
export function remainder(x: i32) {
	const [, r] = pick(i32.const(1))(x, i32.const(7))
	return r
}

// a call used as a statement drops them all
// test: dropped(5) => 5
export function dropped(x: i32) {
	const f = swap
	f(x, x)
	return x
}

// a field can hold one
interface Op extends Struct {
	readonly run: (a: i32, b: i32) => [i32, i32]
}

// test: viaField(7, 2) => [3, 1]
export function viaField(a: i32, b: i32): [i32, i32] {
	const op = Struct.create<Op>({ run: divmod })
	return struct.get(op, 'run')(a, b)
}
