function helper(a: i32) {
	return a
}

function nothing(a: i32) {}

export function calls(a: i32) {
	helper(a)
	nothing(a)
	const g = i32.add // error: intrinsics can only be called directly
	const h = i32 // error: intrinsics can only be called directly
	helper?.(a) // error: optional chaining
	const m = nothing(a) // error: a void call has no value
	return a
}
