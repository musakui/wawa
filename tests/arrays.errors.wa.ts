interface Words extends Arr<i32> {}
interface Bytes extends Arr<u8> {}
interface Floats extends Arr<f64> {}
interface Fixed extends ConstArr<i32> {}
interface Node extends Struct {
	value: i32
}
interface Boxes extends Arr<Node> {}

// declarations
export interface Exported extends Arr<i32> {} // error: an array cannot be exported
interface WithMember extends Arr<i32> {
	x: i32 // error: an array has no members
}
interface BadElement extends Arr<number> {} // error: element type 'number' is not a WASM type
interface Below extends Words {} // error: an array extends `Arr<E>` or `ConstArr<E>` directly

// making one
export function noType() {
	return array.new_default(i32.const(1)) // error: needs the array as a type argument
}
export function noDefault() {
	return array.new_default<Boxes>(i32.const(1)) // error: the elements cannot be null, so they have no default
}

// `Arr<u8>` and `Arr<i32>` are one type to TypeScript, and two to WASM
function takesWords(w: Words) {
	return array.len(w)
}
export function wrongType(b: Bytes) {
	return takesWords(b) // error: type mismatch
}
export function mismatchedCopy(w: Words, b: Bytes) {
	array.copy(w, i32.const(0), b, i32.const(0), i32.const(1)) // error: stored the same way
}

// what follows is TypeScript's to report, with no diagnostic of ours (but for the last, which ours
// reports as well): `arrays.test.js` checks that TypeScript does
export function assignFixed(f: Fixed) {
	array.set(f, i32.const(0), i32.const(1))
}
export function wrongElement(w: Words) {
	array.set(w, i32.const(0), f64.const(1))
}
export function wrongArray(w: Words, f: Floats) {
	array.copy(w, i32.const(0), f, i32.const(0), i32.const(1)) // error: stored the same way
}

// a variable that may be null is checked too, and not only a value that is made in place
export function nullableWrongType(b: Bytes | null): Words | null {
	return b // error: type mismatch
}

// `T[]` and `Array<T>` are not arrays here
export function native(): i32[] {
	// error: plain arrays are not supported
	return [] // error: returning several values needs a tuple return type
}

export function packedParam(x: u8) {
	// error: 'u8' is not valid as a value
	return x
}
export function packedResult(): s16 {
	// error: 's16' is not valid as a value
	return i32.const(0)
}
export function packedLocal() {
	const y: u16 = i32.const(1) // error: 'u16' is not valid as a value
	return y
}

// a module-level array is made of constants, as a struct is
const computed = array.new_default<Bytes>(i32.add(i32.const(1), i32.const(2))) // error: made of constants
const computedItem = array.new_fixed<Words>(i32.const(1), i32.add(i32.const(1), i32.const(1))) // error: made of constants
