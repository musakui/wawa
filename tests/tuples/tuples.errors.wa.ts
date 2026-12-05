declare function pair(): [i32, i32]

export function noAnnotation(a: i32) {
	return [a, a] // error: needs a tuple return type
}

export function arrayType(a: i32): i32[] {
	// error: arrays are not supported
	return [a] // error: needs a tuple return type
}

export function empty(): [] {
	// error: an empty tuple is not supported
	return []
}

export function elements(a: i32): [i32, number] {
	// error: tuple type 'number' is not a WASM type
	return [a, a] // ts: i32 is not assignable to number
}

export function restElement(a: i32): [i32, ...i32[]] {
	// error: tuple cannot have rest or optional elements
	return [a]
}

export function optionalElement(a: i32): [i32, i32?] {
	// error: tuple cannot have rest or optional elements
	return [a]
}

export function nested(a: i32): [i32, [i32, i32]] {
	// error: tuple type '[i32, i32]' is not a WASM type
	return [a, a] // ts: i32 is not assignable to [i32, i32]
}

export function param(t: [i32, i32]) {
	// error: type '[i32, i32]' is not a WASM type
	return i32.const(1)
}

export function asValue(a: i32) {
	const t = pair() // error: a tuple is not a value
	return a
}

export function asArgument(a: i32) {
	return i32.add(pair(), a) // error: a tuple is not a value
}

export function indexed(a: i32) {
	return pair()[0] // error: unsupported syntax: element access
}

export function passed(a: i32): [i32, i32] {
	return pair() // no error
}

export function wrongCall(a: i32): [i32, i64] {
	return pair() // ts: [i32, i32] is not assignable to [i32, i64]
}

export function bareReturn(a: i32) {
	return pair() // error: a tuple is not a value
}

export function restDestructure(a: i32) {
	const [x, ...rest] = pair() // error: only plain names
	return x
}

export function nestedDestructure(a: i32) {
	const [x, [y]] = pair() // error: only plain names
	return x
}

export function defaultDestructure(a: i32) {
	const [x = i32.const(1)] = pair() // error: only plain names
	return x
}

export function notATuple(a: i32) {
	const [x] = i32.add(a, a) // error: only a call that returns a tuple
	return a
}

export function notACall(a: i32) {
	const [x, y] = [a, a] // error: destructuring needs a call
	return x
}

export function assignment(a: i32) {
	let x = a
	let y = a
	;[x, y] = pair() // error: only local variables and parameters can be assigned
	return x
}

export const [g1, g2] = pair() // error: unsupported syntax: destructuring

export function exported(a: i32): [v128, i32] {
	// error: v128 cannot cross the JS boundary
	return [i32x4.const(0, 0, 0, 0), a]
}
