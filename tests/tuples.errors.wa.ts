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

export function restElement(a: i32): [i32, ...i32[]] {
	// error: tuple cannot have rest or optional elements
	return [a]
}

export function optionalElement(a: i32): [i32, i32?] {
	// error: tuple cannot have rest or optional elements
	return [a]
}

declare function nested(a: i32): [i32, [i32, i32]] // error: tuple type '[i32, i32]' is not a WASM type

export function param(t: [i32, i32]) {
	// error: type '[i32, i32]' is not a WASM type
	return i32.const(1)
}

export function asValue(a: i32) {
	const t = pair() // error: a tuple is not a value
	return a
}

export function indexed(a: i32) {
	return pair()[0] // error: unsupported syntax: ElementAccessExpression
}

export function passed(a: i32): [i32, i32] {
	return pair() // no error
}

export function bareReturn(a: i32) {
	return pair() // error: a tuple is not a value
}

export function restDestructure(a: i32) {
	const [x, ...rest] = pair() // error: only plain names
	return x
}

export function defaultDestructure(a: i32) {
	const [x = i32.const(1)] = pair() // error: only plain names
	return x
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

function single(): [i32] {
	// error: a one-element tuple is not supported
	return [i32.const(1)]
}
