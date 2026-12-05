function divmod(a: i32, b: i32): [i32, i32] {
	return [i32.div_s(a, b), i32.rem_s(a, b)]
}

function forward(a: i32, b: i32): [i32, i32] {
	return divmod(a, b)
}

function mixed(a: i32): [i32, i64, f64] {
	return [a, i64.extend_i32_s(a), f64.convert_i32_s(a)]
}

export function swap(a: i32, b: i32): [i32, i32] {
	return [b, a]
}

export function use(x: i32) {
	const [q, r] = divmod(x, i32.const(10))
	return i32.add(q, r)
}

export function remainder(x: i32) {
	const [, r] = forward(x, i32.const(7))
	return r
}

export function quotient(x: i32) {
	// results that are not listed are dropped
	const [q] = divmod(x, i32.const(7))
	return q
}

export function widest(x: i32) {
	const [a, b, c] = mixed(x)
	return f64.add(f64.add(f64.convert_i64_s(b), c), f64.convert_i32_s(a))
}

export function ignored(x: i32) {
	divmod(x, i32.const(3))
	return x
}
