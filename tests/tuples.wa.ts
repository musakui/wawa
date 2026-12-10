// wat: /\(result i32 i32\)/
// wat: /\(return\s+\(i32\.div_s \(local\.get \$a\) \(local\.get \$b\)\)\s+\(i32\.rem_s \(local\.get \$a\) \(local\.get \$b\)\)\s*\)/
// wat: /\(call \$divmod \(local\.get \$x\) \(i32\.const 10\)\)\s+\(local\.set \$r\)\s+\(local\.set \$q\)/
function divmod(a: i32, b: i32): [i32, i32] {
	return [i32.div_s(a, b), i32.rem_s(a, b)]
}

function forward(a: i32, b: i32): [i32, i32] {
	return divmod(a, b)
}

function mixed(a: i32): [i32, i64, f64] {
	return [a, i64.extend_i32_s(a), f64.convert_i32_s(a)]
}

// test: swap(1, 2) => [2, 1]
export function swap(a: i32, b: i32): [i32, i32] {
	return [b, a]
}

// test: use(47) => 4 + 7
export function use(x: i32) {
	const [q, r] = divmod(x, i32.const(10))
	return i32.add(q, r)
}

// test: remainder(50) => 1
export function remainder(x: i32) {
	const [, r] = forward(x, i32.const(7))
	return r
}

// test: quotient(50) => 7
export function quotient(x: i32) {
	// results that are not listed are dropped
	const [q] = divmod(x, i32.const(7))
	return q
}

// test: widest(3) => 9
export function widest(x: i32) {
	const [a, b, c] = mixed(x)
	return f64.add(f64.add(f64.convert_i64_s(b), c), f64.convert_i32_s(a))
}

// test: ignored(5) => 5
export function ignored(x: i32) {
	divmod(x, i32.const(3))
	return x
}

// a tuple of v128 can be exported. JS cannot call it, but another module can.
export function exported(a: i32): [v128, i32] {
	return [i32x4.of(0, 0, 0, 0), a]
}
