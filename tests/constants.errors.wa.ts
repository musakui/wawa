export function constants() {
	const ok1 = i32.const(10)
	const ok2 = i32.const(-2147483648)
	const ok3 = i32.const(0xff)
	const ok4 = i64.const(10n)
	const ok5 = f32.const(1.5)
	const ok6 = f64.const(-0.25)
	const ok7 = i64.const(10)
	const ok8 = i64.const(-9007199254740991)
	const ok9 = i64.const(9007199254740993n)
	const a = i32.const(6.9) // error: 6.9 is not an integer
	const b = i32.const(2147483648) // error: out of range for i32
	const c = i64.const(9223372036854775808n) // error: out of range for i64
	const e = i64.const(1.5) // error: 1.5 is not an integer
	const x = 10 // error: unsupported syntax: NumericLiteral
	const f = i32.const(x) // error: needs a numeric literal
	const g = i32.const(1 + 2) // error: needs a numeric literal
	const h = 5n // error: unsupported syntax: BigIntLiteral
	const big64 = f64.const(1e999) // error: invalid for f64
	const big32 = f32.const(3.4e39) // error: invalid for f32
	return a
}
