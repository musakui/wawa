// needs: structs
// imports: { env: { make: (n) => ({ n }), read: (o) => (o ? o.n : -1), nothing: () => null } }

// the host's own values, which WebAssembly can hold and hand back but cannot look into. Like a
// struct, an `externref` is not null, and `externref | null` is one that can be.
// wat: /\(import "env" "make" \(func \$make \(param i32\) \(result \(ref extern\)\)\)\)/
// wat: /\(import "env" "read" \(func \$read \(param externref\) \(result i32\)\)\)/
// wat: /\(ref\.null extern\)/
// wat: /\(ref\.is_null \(call \$nothing\)\)/
// wat: /\(extern\.convert_any /
// wat: /\(any\.convert_extern /
declare function make(n: i32): externref
declare function read(o: externref | null): i32
declare function nothing(): externref | null

interface Box extends Struct {
	n: i32
}

// test: roundTrip(7) => 7
export function roundTrip(n: i32) {
	return read(make(n))
}

// a null is a value of the nullable type, and `ref.is_null` tells it apart
// test: absent() => 1
export function absent() {
	return ref.is_null(nothing())
}

// test: present() => 0
export function present() {
	return ref.is_null(make(i32.const(1)))
}

// `null` is the null of the type it is used as
// test: nullRead() => -1
export function nullRead() {
	return read(null)
}

// a host reference can be held in a field, and a nullable one starts null
interface Holder extends Struct {
	held: externref
	maybe: externref | null
}

// test: held(4) => 4
export function held(n: i32) {
	const h = Struct.create<Holder>({ held: make(n), maybe: null })
	return read(struct.get(h, 'held'))
}

// test: maybe() => 1
export function maybe() {
	const h = Struct.create<Holder>({ held: make(i32.const(1)), maybe: null })
	return ref.is_null(struct.get(h, 'maybe'))
}

// a reference that cannot be null is made from one that can by `ref.as_non_null`, which traps on null
// wat: /\(func \$strict \(param \$o \(ref extern\)\) \(result i32\)/
// wat: /\(ref\.as_non_null /
function strict(o: externref) {
	return read(o)
}

// test: kept(3) => 3
export function kept(n: i32) {
	return strict(ref.as_non_null(make(n)))
}

// test: keptNull() throws WebAssembly.RuntimeError
export function keptNull() {
	return strict(ref.as_non_null(nothing()))
}

// `anyref` and `externref` convert both ways, and a null stays a null
// test: viaAny() => 1
export function viaAny() {
	return ref.is_null(externref.convert_any(anyref.convert_extern(nothing())))
}

// test: viaAnyKept() => 0
export function viaAnyKept() {
	return ref.is_null(externref.convert_any(anyref.convert_extern(make(i32.const(2)))))
}

// test: boxed() => 0
export function boxed() {
	const b = Struct.create<Box>({ n: i32.const(5) })
	// the host gets an object it cannot look into, so its `n` is not 5 (`undefined` is 0 as an i32)
	return read(externref.convert_any(b))
}

// test: anyNull() => 1
export function anyNull() {
	const a: anyref | null = null
	return ref.is_null(a)
}

// test: funcNull() => 1
export function funcNull() {
	const f: funcref | null = null
	return ref.is_null(f)
}

// a host reference is an argument, a result and a local like any other value
// test: pass(2) => 2
export function pass(n: i32) {
	const o = make(n)
	return read(o)
}

// an array is under `anyref` as a struct is, so a test from one tells an array from nothing
interface Words extends Arr<i32> {}

// test: arrayTest() => 1
export function arrayTest() {
	return ref.test<Words>(anyref.from(array.new_default<Words>(i32.const(2))))
}

// test: arrayNull() => 0
export function arrayNull() {
	const a: anyref | null = null
	return ref.test<Words>(a)
}
