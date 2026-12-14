export const reexported = Tag.import<[code: i32]>() // error: cannot be exported
let mutable = Tag.import<[code: i32]>() // error: must be declared with `const`
const untyped = Tag.import() // error: needs a payload tuple
const dynamic = Tag.import<[]>(`a${'b'}`) // error: must be string literals
const shared = Tag.import<[]>(),
	other = i32.const(1) // error: cannot be shared

export function misuse() {
	const t = Tag.import<[]>() // error: must initialize a module-level const
	return i32.const(0)
}
