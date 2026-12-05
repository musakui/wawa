const ok1 = i32.const(10)
const ok2 = i32.const(-2147483648)
const ok3 = i32.const(0xff)
const ok4 = i64.const(10n)
const ok5 = f32.const(1.5)
const ok6 = f64.const(-0.25)
const ok7 = i64.const(10)
const ok8 = i64.const(-9007199254740991)
const ok9 = i64.const(9007199254740993n)

export function constants() {
	const a = i32.const(6.9) // error: 6.9 is not an integer
	const b = i32.const(2147483648) // error: out of range for i32
	const c = i64.const(9223372036854775808n) // error: out of range for i64
	const d = i32.const(10n) // error: needs a number literal
	const e = i64.const(1.5) // error: 1.5 is not an integer
	const e2 = i64.const(9007199254740993) // error: use a bigint literal
	const e3 = f32.const(10n) // error: needs a number literal
	const x = 10 // error: bare literal
	const f = i32.const(x) // error: needs a numeric literal
	const g = i32.const(1 + 2) // error: needs a numeric literal
	const h = 5 // error: bare literal
	return a
}
