interface Point extends Struct {
	readonly x: i32
	n: i32
}

// the field is part of the instruction, so it is written out
export function computed(p: Point) {
	return struct.get(p, `${'n'}`) // error: the field is written as a string literal
}
export function computedSet(p: Point) {
	struct.set(p, `${'n'}`, i32.const(1)) // error: the field is written as a string literal
}

// the extension is for a packed field
export function notPacked(p: Point) {
	return struct.get_s(p, 'n') // error: 'n' is not a packed field
}
export function notPackedU(p: Point) {
	return struct.get_u(p, 'x') // error: 'x' is not a packed field
}
