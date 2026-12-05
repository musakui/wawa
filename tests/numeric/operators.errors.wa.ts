export function operators(a: i32, b: i32) {
	const sum = a + b // error: operator '+'; use i32.add
	const prod = a * b // error: operator '*'; use i32.mul
	const lt = a < b // error: operator '<'; use i32.lt_s
	const eq = a === b // error: operator '==='; use i32.eq
	const neg = -a // error: operator '-'
	let c = i32.const(1)
	c += b // error: operator '+='; use i32.add
	c++ // error: operator '++'
	++c // error: operator '++'
	return c
}
