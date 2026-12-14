// needs: structs
// a number held in a reference, with no allocation. Like a struct, an `i31ref` is not null, and
// `i31ref | null` is one that can be.
// wat: /\(ref\.i31 \(local\.get \$n\)\)/
// wat: /\(i31\.get_s /
// wat: /\(i31\.get_u /
// wat: /\(global \$seven \(ref i31\) \(ref\.i31 \(i32\.const 7\)\)\)/
// wat: /\(ref\.test \(ref i31\) /
// wat: /\(ref\.cast \(ref i31\) /
interface Box extends Struct {
	n: i32
}

// the module-level one is a constant
const seven = i31ref.from(i32.const(7))

// test: roundTrip(7) => 7
// test: roundTrip(-5) => -5
export function roundTrip(n: i32) {
	return i31ref.get_s(i31ref.from(n))
}

// 31 bits: the top one is dropped, so a number that needs 32 comes back as its low 31
// test: signed(-1) => -1
// test: signed(1073741824) => -1073741824
export function signed(n: i32) {
	return i31ref.get_s(i31ref.from(n))
}

// the same bits read as unsigned are `2^31 - 1` for `-1`
// test: unsigned(-1) => 2147483647
// test: unsigned(5) => 5
export function unsigned(n: i32) {
	return i31ref.get_u(i31ref.from(n))
}

// test: constant() => 7
export function constant() {
	return i31ref.get_u(seven)
}

// an `anyref` is a number or a struct, and a test says which
function describe(a: anyref | null) {
	if (ref.test<i31ref>(a)) {
		return i31ref.get_s(ref.cast<i31ref>(a))
	}
	return i32.const(-1)
}

// test: number() => 42
export function number() {
	return describe(anyref.from(i31ref.from(i32.const(42))))
}

// test: boxed() => -1
export function boxed() {
	return describe(anyref.from(Struct.create<Box>({ n: i32.const(42) })))
}

// test: absent() => -1
export function absent() {
	return describe(null)
}

// a struct is not an `i31`, and a cast that is wrong traps
// test: wrongCast() throws WebAssembly.RuntimeError
export function wrongCast() {
	return i31ref.get_s(ref.cast<i31ref>(anyref.from(Struct.create<Box>({ n: i32.const(1) }))))
}

// a number can go to the host as an opaque value and back
// test: viaExtern() => 9
export function viaExtern() {
	const e = externref.convert_any(i31ref.from(i32.const(9)))
	return i31ref.get_s(ref.cast<i31ref>(anyref.convert_extern(e)))
}

// an `i31` is under `eq`, so it is compared as a reference is
// test: sameNumber() => 1
export function sameNumber() {
	return ref.eq(i31ref.from(i32.const(5)), i31ref.from(i32.const(5)))
}

// test: otherNumber() => 0
export function otherNumber() {
	return ref.eq(i31ref.from(i32.const(5)), i31ref.from(i32.const(6)))
}

// the nullable type is a null, or a number
// test: nullIs() => 1
export function nullIs() {
	const n: i31ref | null = null
	return ref.is_null(n)
}

// test: numberIsnt() => 0
export function numberIsnt() {
	const n: i31ref | null = i31ref.from(i32.const(3))
	return ref.is_null(n)
}

// a null is the same as another null, and is not a number
// test: nullsEqual() => 1
export function nullsEqual() {
	const n: i31ref | null = null
	return ref.eq(n, n)
}

// test: nullNotNumber() => 0
export function nullNotNumber() {
	const n: i31ref | null = null
	return ref.eq(n, i31ref.from(i32.const(0)))
}

// reading a null traps, and so does `ref.as_non_null`
// test: readNull() throws WebAssembly.RuntimeError
export function readNull() {
	const n: i31ref | null = null
	return i31ref.get_s(n)
}

// test: assertNumber() => 8
export function assertNumber() {
	const n: i31ref | null = i31ref.from(i32.const(8))
	return i31ref.get_s(ref.as_non_null(n))
}

// test: assertNull() throws WebAssembly.RuntimeError
export function assertNull() {
	return i31ref.get_s(ref.as_non_null(nothing()))
}

function nothing(): i31ref | null {
	return null
}

// a field can hold a number or nothing
interface Slot extends Struct {
	value: i31ref | null
}

// test: slot() => 1
export function slot() {
	const s = Struct.create<Slot>({ value: null })
	return ref.is_null(struct.get(s, 'value'))
}
