const T = Tag.create<[code: i32]>()
const Empty = Tag.create<[]>()
const bad1 = Tag.create<[a: number]>() // error: tag payload type 'number' is not a WASM type
let bad2 = Tag.create<[]>() // error: must be declared with `const`
const bad3 = Tag.create<[a?: i32]>() // error: rest or optional
const x = i32.const(1)
const notTag = i32.const(2)

export function misuse(a: i32) {
	const t = Tag.create<[]>() // error: `Tag.create` must initialize a module-level const
	const r = Tag.throw(Empty) // error: `Tag.throw` is only valid as a statement
	throw a // error: only the caught value can be thrown
	return a
}

export function throwReturned(a: i32) {
	return Tag.throw(Empty) // error: `Tag.throw` is only valid as a statement
}

export function throws(a: i32) {
	Tag.throw(notTag) // error: the tag must be a module-level const declared with `Tag.create`
	return a
}

export function tries(a: i32) {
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
		if (Tag.is(e, T)) {
			return Tag.arg(e, 1) // error: the index of `Tag.arg` is past the end of the payload
		}
	}
	return a
}

export function computedIndex(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		if (Tag.is(e, T)) {
			return Tag.arg(e, a) // error: the index of `Tag.arg` must be a literal
		}
	}
	return a
}

export function notCaught(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		const other = a
		return Tag.arg(other, 0) // error: the payload is read from the catch binding
	}
	return a
}

// the `else` branch matched no tag, so it has no payload
export function inCatchAll(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		if (Tag.is(e, T)) {
			return a
		} else {
			return Tag.arg(e, 0) // error: the index of `Tag.arg` is past the end of the payload
		}
	}
	return a
}

export function chains(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		if (Tag.is(e, T)) {
			return Tag.arg(e, 0)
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

export function finalizer(a: i32) {
	try {
		Tag.throw(Empty)
	} catch {
		return a
	} finally {
		// error: unsupported syntax: `finally`
		return a
	}
}

export function finalizerOnly(a: i32) {
	try {
		Tag.throw(Empty)
	} finally {
		// error: unsupported syntax: `finally`
		a
	}
	return a
}

export function misc(a: i32) {
	const t = Tag.is(a, T) // error: `Tag.is` is only valid as a condition in a catch chain
	return a
}
