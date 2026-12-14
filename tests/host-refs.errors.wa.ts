declare function make(n: i32): externref

// a reference that cannot be null has no value to start with, so it needs an initializer
export function uninitialized(n: i32) {
	let o: externref // error: needs an initializer
	return n
}

export function initialized(n: i32) {
	const o = make(n)
	return n
}
