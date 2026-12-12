export function operators(a: i32, b: i32) {
	const neg = -a // error: unsupported syntax: PrefixUnaryExpression
	let c = i32.const(1)
	return c
}

// a comparison is a condition, so it cannot be stored or returned
export function stored(a: i32, b: i32) {
	const lt = a < b // error: unsupported syntax: BinaryExpression
	const eq = a === b // error: unsupported syntax: BinaryExpression
	return a
}

// a comparison is of two numbers of the same type
export function mixed(a: i32, x: f64) {
	// oxfmt-ignore
	if (a < x) { // error: unsupported syntax: BinaryExpression
		return a
	}
	return a
}

export function conditional(a: i32, x: f32) {
	const c = i32.eq(a, a) ? a : x // error: both arms of a conditional must have the same type
	const d = x ? a : a // error: condition must be i32, got f32
	return a
}
