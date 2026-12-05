// A bare `if (x)` narrows `x` to `never` afterwards, so each case gets its own function.
export function ifCondition(a: i32, b: f32) {
	// oxfmt-ignore
	if (b) { // error: condition must be i32, got f32
		return a
	}
	return a
}

export function whileCondition(a: i32, b: f32) {
	while (f32.add(b, b)) {} // error: condition must be i32, got f32
	return a
}

export function forCondition(a: i32, b: f32) {
	for (let i = i32.const(0); b; i = i32.add(i, a)) {} // error: condition must be i32, got f32
	return a
}

export function valid(a: i32) {
	for (let j = i32.const(0); i32.lt_s(j, a); j = i32.add(j, i32.const(1))) {}
	for (;;) {
		break
	}
	return a
}

export function conditional(a: i32, x: f32) {
	const c = i32.eq(a, a) ? a : x // error: both arms of a conditional must have the same type
	const d = x ? a : a // error: condition must be i32, got f32
	return a
}

export function stored(a: i32, b: i32) {
	const c = a < b // error: unsupported operator '<'
	return a
}
