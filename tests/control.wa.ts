// test: factorial(5) => 120
export function factorial(n: i32) {
	let result = i32.const(1)

	while (i32.gt_s(n, i32.const(1))) {
		result = i32.mul(result, n)
		n = i32.sub(n, i32.const(1))
	}

	return result
}

// test: sum(5) => 10
// the loop stops at 100
// test: sum(1000) => 4950
export function sum(n: i32) {
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		if (i32.eq(i, i32.const(100))) {
			break
		} else {
			total = i32.add(total, i)
		}
	}
	return total
}
