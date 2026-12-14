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
	Tag.throw(notTag) // error: the tag must be a module-level const declared with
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

// a handler is an expression, so there is no `return`, `break` or `continue` to leave a match with
export function blockHandler(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(e, [
			T,
			(code) => {
				// error: a handler is an expression
				return code
			},
		])
	}
	return a
}

export function notArrow(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(e, [T, blockHandler]) // error: a handler is an arrow function
	}
	return a
}

export function notPair(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(e, T) // error: a case is `[Tag, (payload) => value]`
	}
	return a
}

export function duplicate(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(
			e,
			[T, (code) => code],
			[T, (code) => code], // error: unreachable duplicate catch
		)
	}
	return a
}

export function afterOtherwise(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(
			e,
			[Tag.otherwise(), () => a],
			[T, (code) => code], // error: a case after `Tag.otherwise()` is unreachable
		)
	}
	return a
}

export function notCaught(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(a, [T, (code) => code]) // error: must be given the catch binding
	}
	return a
}

export function notATag(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(e, [notTag, () => a]) // error: the tag must be a module-level const declared with
	}
	return a
}

// the whole catch block is the match, so the statements around it are not
export function notAlone(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		Tag.throw(Empty)
		return Tag.match(e, [T, (code) => code]) // error: `Tag.match` must be the whole body of a `catch (e)`
	}
	return a
}

// run for effect, a handler must be a call or an assignment
export function statementValue(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		Tag.match(e, [T, (code) => code]) // error: only calls and assignments
	}
	return a
}

// the caught value is not a value to a handler either
export function usedInHandler(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(e, [T, () => e]) // error: the caught value can only be used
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

// only the caught value can be rethrown, and only where there is one
export function rethrowOther(a: i32) {
	Tag.rethrow(a) // error: only the caught value can be rethrown
	return a
}

export function rethrowValue(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		const v = Tag.rethrow(e) // error: `Tag.rethrow` is only valid as a statement
	}
	return a
}

export function rethrowNotBinding(a: i32) {
	try {
		Tag.throw(Empty)
	} catch (e) {
		return Tag.match(e, [T, () => Tag.rethrow(a)]) // error: only the caught value can be rethrown
	}
	return a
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
	const t = Tag.match(a, [T, (code) => code]) // error: `Tag.match` must be the whole body of a `catch (e)`
	const o = Tag.otherwise() // error: `Tag.otherwise` is only valid as a case of `Tag.match`
	return a
}
