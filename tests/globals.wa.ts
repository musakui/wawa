const LIMIT = i32.const(100)

// test: sum(5) => 10
// the loop stops at `LIMIT`
// test: sum(1000) => 4950
export function sum(n: i32) {
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		if (i32.eq(i, LIMIT)) {
			break
		} else {
			total = i32.add(total, i)
		}
	}
	return total
}
