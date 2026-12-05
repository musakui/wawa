const T = Tag.create<[code: i32]>()
const Empty = Tag.create<[]>()
const bad1 = Tag.create<[a: number]>() // error: tag payload type 'number' is not a WASM type
let bad2 = Tag.create<[]>() // error: must be declared with `const`
const bad3 = Tag.create<[a?: i32]>() // error: rest or optional
const x = i32.const(1)
const notTag = i32.const(2)

export function misuse(a: i32) {
	const t = Tag.create<[]>() // error: `Tag.create` must initialize a module-level const
	const r = Tag.throw(Empty) // error: `Tag.throw` must be its own statement
	throw a // error: unsupported syntax: `throw`
	return a
}

export function throws(a: i32) {
	Tag.throw(notTag) // error: the tag must be a module-level const declared with `Tag.create`
	return a
}

export function tries(a: i32) {
	// oxfmt-ignore
	try { a } finally { a } // error: `finally`
	try {
		a // error: only calls and assignments
	} catch (e) {
		const v = e // error: the caught value can only be used
	}
	return a
}

export function noElse(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		// oxfmt-ignore
		if (Tag.is(e, T)) { // error: a catch chain must end in `else`
			return e.args[1] // error: `args` index must be a literal in range
		}
	}
	return a
}

export function chains(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		if (Tag.is(e, T)) {
			return e.args[0]
		} else if (Tag.is(e, T)) {
			// error: unreachable duplicate catch
			return a
		} else if (a) {
			// error: catch conditions must be `Tag.is(e, Tag)`
			return a
		} else {
			return a
		}
	}
	return a
}

export function misc(a: i32) {
	const t = Tag.is(a, T) // error: `Tag.is` is only valid as a condition in a catch chain
	return a
}
