interface Bytes extends Arr<u8> {}

// an array global that is null until it is made, which is how a buffer is kept between calls
// wat: /\(global \$buf \(mut \(ref null \$Bytes\)\) \(ref\.null \$Bytes\)\)/
let buf: Bytes | null = null
let used = i32.const(0)

function reset(n: i32) {
	buf = array.new_default<Bytes>(n)
	used = i32.const(0)
}

function put(b: i32) {
	if (i32.eqz(ref.is_null(buf))) {
		array.set(ref.as_non_null(buf), used, b)
		used = i32.add(used, i32.const(1))
	}
}

function at(i: i32) {
	if (i32.eqz(ref.is_null(buf))) {
		return array.get(ref.as_non_null(buf), i)
	}
	return i32.const(-1)
}

// test: before() => -1
export function before() {
	return at(i32.const(0))
}

// test: roundtrip() => 207
export function roundtrip() {
	reset(i32.const(4))
	put(i32.const(200))
	put(i32.const(7))
	return i32.add(at(i32.const(0)), at(i32.const(1)))
}

// a buffer that is full is replaced by a bigger one that holds what the old one did
// test: grow() => 3
export function grow() {
	reset(i32.const(2))
	put(i32.const(1))
	put(i32.const(2))
	if (i32.eqz(ref.is_null(buf))) {
		const old = ref.as_non_null(buf)
		const bigger = array.new_default<Bytes>(i32.const(8))
		array.copy(bigger, i32.const(0), old, i32.const(0), array.len(old))
		buf = bigger
	}
	put(i32.const(3))
	return at(i32.const(2))
}

// a module-level array is made at start-up, so it is never null and needs no check
// wat: /\(global \$scratch \(ref \$Bytes\) \(array\.new_default \$Bytes \(i32\.const 8\)\)\)/
const scratch = array.new_default<Bytes>(i32.const(8))

// wat: /\(global \$table \(ref \$Bytes\) \(array\.new_fixed \$Bytes 3 \(i32\.const 10\) \(i32\.const 20\) \(i32\.const 30\)\)\)/
const table = array.new_fixed<Bytes>(i32.const(10), i32.const(20), i32.const(30))

// wat: /\(global \$ones \(ref \$Bytes\) \(array\.new \$Bytes \(i32\.const 1\) \(i32\.const 4\)\)\)/
const ones = Arr.create<Bytes>(i32.const(1), i32.const(4))

// the elements of a `const` array can still be assigned
// test: constant() => 42
export function constant() {
	array.set(scratch, i32.const(2), i32.const(42))
	return array.get(scratch, i32.const(2))
}

// test: initial() => 51
export function initial() {
	const sum = i32.add(array.get(table, i32.const(1)), array.get(ones, i32.const(3)))
	return i32.add(sum, array.get(table, i32.const(2)))
}

// test: lengths() => 15
export function lengths() {
	return i32.add(i32.add(array.len(scratch), array.len(table)), array.len(ones))
}
