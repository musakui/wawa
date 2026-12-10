// test: big() => 9n
export function big() {
	return i64.add(i64.const(10n), i64.const(-1n))
}

// test: mix(3, 4) ~> 4.8
export function mix(a: f32, b: f32) {
	return f32.div(f32.mul(a, b), f32.const(2.5))
}
