export const reexported = Global.import<i32>() // error: cannot be exported
const wide = Global.import<anyref>() // error: only `externref` and `funcref`
const untyped = Global.import() // error: needs its type
const dynamic = Global.import<i32>(`a${'b'}`) // error: must be string literals
const shared = Global.import<i32>(),
	other = i32.const(1) // error: cannot be shared

export function misuse() {
	const g = Global.import<i32>() // error: must initialize a module-level variable
	return g
}
