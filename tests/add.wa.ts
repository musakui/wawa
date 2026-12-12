function add(a: i32, b: i32) {
	return i32.add(a, b)
}

// test: main() => 30
export function main() {
	const x = i32.const(10)
	const y = i32.const(20)
	return add(x, y)
}
