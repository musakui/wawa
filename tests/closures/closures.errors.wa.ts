function okay(n: i32) {
	let count = i32.const(0)
	const f = () => {
		count = i32.add(count, n)
		return count
	}
	return f()
}

function selfReference() {
	const f: () => i32 = () => f() // error: the variable it is being assigned to
	return f()
}

function loopVariable() {
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, i32.const(3)); i = i32.add(i, i32.const(1))) {
		const f = () => i // error: declared in a `for` header
		total = i32.add(total, f())
	}
	return total
}

function destructured() {
	let [a, b] = pair() // error: cannot come from destructuring
	const f = () => a
	a = i32.add(a, b)
	return f()
}

function pair(): [i32, i32] {
	return [i32.const(1), i32.const(2)]
}

function notWasm() {
	const f = (x: number) => x // error: must be WASM types
	return i32.const(0)
}

function parameters() {
	const a = (x: i32 = i32.const(1)) => x // error: rest, optional and default parameters
	const b = (...xs: i32[]) => i32.const(0) // error: must be WASM types | rest, optional and default parameters
	return i32.const(0)
}

function generic() {
	const f = <T>(x: T) => x // error: generic functions
	return i32.const(0)
}

function sneaky(n: i32) {
	return n
}

export function exportedClosure() {
	// error: cannot cross the JS boundary
	return (x: i32) => x
}

const top = () => i32.const(1) // error: initialized with a constant
