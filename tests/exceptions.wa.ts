export const OutOfRange = Tag.create<[code: i32]>()
const Overflow = Tag.create<[]>()
const Pair = Tag.create<[a: i32, b: f64]>()

function risky(x: i32) {
	if (i32.lt_s(x, i32.const(0))) {
		Tag.throw(OutOfRange, i32.const(1))
	}
	if (i32.gt_s(x, i32.const(100))) {
		Tag.throw(Overflow)
	}
	if (i32.eq(x, i32.const(50))) {
		Tag.throw(Pair, i32.const(7), f64.const(2.5))
	}
	return x
}

// the payload is the parameters of the handler, and the last case takes what is left
export function safe(x: i32) {
	try {
		return risky(x)
	} catch (e) {
		return Tag.match(
			e,
			[OutOfRange, (code) => code],
			[Pair, (a, b) => i32.add(a, i32.trunc_f64_s(b))],
			[Tag.otherwise(), () => i32.const(-1)],
		)
	}
}

// no `Tag.otherwise()`: what no case names propagates to the caller
export function partial(x: i32) {
	try {
		return risky(x)
	} catch (e) {
		return Tag.match(e, [OutOfRange, (code) => i32.add(code, i32.const(10))])
	}
	return i32.const(0)
}

// a catch-all with no binding
export function swallow(x: i32) {
	let count = i32.const(0)
	try {
		risky(x)
		count = i32.const(1)
	} catch {
		count = i32.const(2)
	}
	return count
}

// as a statement, a handler is run for its effect: a call or an assignment
export function nested(x: i32) {
	let total = i32.const(0)
	while (i32.lt_s(total, i32.const(10))) {
		try {
			try {
				total = i32.add(total, risky(x))
			} catch {
				Tag.throw(OutOfRange, i32.const(3))
			}
		} catch (e) {
			Tag.match(
				e,
				[OutOfRange, (code) => (total = i32.add(total, code))],
				[Tag.otherwise(), () => (total = i32.const(100))],
			)
		}
	}
	return total
}

// not caught here, so it propagates to the caller
export function propagates(x: i32) {
	return risky(x)
}

// `throw e` throws the caught exception again, with its payload
export function rethrow(x: i32) {
	try {
		risky(x)
	} catch (e) {
		throw e
	}
	return i32.const(0)
}

// one tag is handled, and what else was thrown goes on
export function select(x: i32) {
	try {
		risky(x)
	} catch (e) {
		return Tag.match(e, [OutOfRange, (code) => i32.add(code, i32.const(1))])
	}
	return i32.const(0)
}

// an outer handler sees the payload of what an inner one threw again
export function passedOn(x: i32) {
	try {
		try {
			risky(x)
		} catch (e) {
			throw e
		}
	} catch (e) {
		return Tag.match(e, [OutOfRange, (code) => code], [Tag.otherwise(), () => i32.const(-1)])
	}
	return i32.const(0)
}

// a case can throw the caught exception again, with its payload. It has no value to return.
export function rethrowCase(x: i32) {
	try {
		risky(x)
	} catch (e) {
		return Tag.match(
			e,
			[OutOfRange, () => Tag.rethrow(e)],
			[Pair, (a, b) => i32.add(a, i32.trunc_f64_s(b))],
		)
	}
	return i32.const(0)
}

// and so can a match run for its effect, where an outer handler sees what was thrown again
export function rethrowEffect(x: i32) {
	let seen = i32.const(0)
	try {
		try {
			risky(x)
		} catch (e) {
			Tag.match(e, [Pair, (a) => (seen = a)], [Tag.otherwise(), () => Tag.rethrow(e)])
		}
	} catch (e) {
		return Tag.match(e, [OutOfRange, (code) => i32.add(code, i32.const(100))])
	}
	return seen
}
