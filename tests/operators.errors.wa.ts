export function operators(a: i32, b: i32) {
	const lt = a < b // error: unsupported syntax: BinaryExpression
	const eq = a === b // error: unsupported syntax: BinaryExpression
	const neg = -a // error: unsupported syntax: PrefixUnaryExpression
	let c = i32.const(1)
	return c
}
