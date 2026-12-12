interface Words extends Arr<i32> {}
interface Bytes extends Arr<u8> {}
interface Signed extends Arr<s8> {}
interface Shorts extends Arr<u16> {}
interface SignedShorts extends Arr<s16> {}
interface Fixed extends ConstArr<i32> {}
interface Node extends Struct {
	value: i32
}
interface Nodes extends Arr<Node | null> {}
interface Boxes extends Arr<Node> {}
interface Holder extends Struct {
	words: Words
}

// the element type and whether it can be assigned are the whole definition
// wat: /\(type \$Words \(array \(mut i32\)\)\)/
// wat: /\(type \$Bytes \(array \(mut i8\)\)\)/
// wat: /\(type \$Signed \(array \(mut i8\)\)\)/
// wat: /\(type \$Shorts \(array \(mut i16\)\)\)/
// wat: /\(type \$SignedShorts \(array \(mut i16\)\)\)/
// wat: /\(type \$Fixed \(array i32\)\)/
// wat: /\(type \$Nodes \(array \(mut \(ref null \$Node\)\)\)\)/
// wat: /\(array\.new_default \$Words/
// test: sum(4) => 6
export function sum(n: i32) {
	const a = array.new_default<Words>(n)
	for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		array.set(a, i, i)
	}
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		total = i32.add(total, array.get(a, i))
	}
	return total
}

// test: size(7) => 7
export function size(n: i32) {
	return array.len(array.new_default<Words>(n))
}

// a packed element is stored in 8 bits, and the name of the array says how it is read back. The
// sign is only how, so a copy between two arrays that are stored alike keeps the bits.
// wat: /array\.get_u \$Bytes/
// wat: /array\.get_s \$Signed/
// test: packed() => [255, -1]
export function packed(): [i32, i32] {
	const b = array.new_default<Bytes>(i32.const(1))
	const s = array.new_default<Signed>(i32.const(1))
	array.set(b, i32.const(0), i32.const(511))
	array.copy(s, i32.const(0), b, i32.const(0), i32.const(1))
	return [array.get(b, i32.const(0)), array.get(s, i32.const(0))]
}

// test: wide() => [65535, -1]
export function wide(): [i32, i32] {
	const u = array.new_default<Shorts>(i32.const(1))
	const s = array.new_default<SignedShorts>(i32.const(1))
	array.set(u, i32.const(0), i32.const(131071))
	array.copy(s, i32.const(0), u, i32.const(0), i32.const(1))
	return [array.get(u, i32.const(0)), array.get(s, i32.const(0))]
}

// a packed array is filled and made like any other, and keeps the low bits
// test: packedFill() => 4
export function packedFill() {
	const b = Arr.create<Bytes>(i32.const(260), i32.const(2))
	return array.get(b, i32.const(1))
}

// test: outOfRange() throws WebAssembly.RuntimeError
export function outOfRange() {
	const a = array.new_default<Words>(i32.const(2))
	return array.get(a, i32.const(2))
}

// test: fillRange() => 21
export function fillRange() {
	const a = array.new_default<Words>(i32.const(5))
	array.fill(a, i32.const(1), i32.const(7), i32.const(3))
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, array.len(a)); i = i32.add(i, i32.const(1))) {
		total = i32.add(total, array.get(a, i))
	}
	return total
}

// `Arr.create` takes the value first, as `array.new` does
// wat: /array\.new \$Words \(i32\.const 9\) \(i32\.const 3\)/
// test: filled() => 27
export function filled() {
	const a = Arr.create<Words>(i32.const(9), i32.const(3))
	return i32.add(
		i32.add(array.get(a, i32.const(0)), array.get(a, i32.const(1))),
		array.get(a, i32.const(2)),
	)
}

// the ranges of a copy may overlap
// test: overlap() => 4
export function overlap() {
	const a = array.new_fixed<Words>(
		i32.const(1),
		i32.const(2),
		i32.const(3),
		i32.const(4),
		i32.const(5),
	)
	array.copy(a, i32.const(1), a, i32.const(0), i32.const(4))
	return array.get(a, i32.const(4))
}

// an array that cannot be assigned can still be a copy's source
// wat: /array\.new_fixed \$Fixed 3/
// test: constant() => 33
export function constant() {
	const t = array.new_fixed<Fixed>(i32.const(10), i32.const(20), i32.const(30))
	const w = array.new_default<Words>(array.len(t))
	array.copy(w, i32.const(0), t, i32.const(0), array.len(t))
	return i32.add(array.len(w), array.get(w, i32.const(2)))
}

// elements that may be null start as null
// test: refs() => 9
export function refs() {
	const a = array.new_default<Nodes>(i32.const(2))
	array.set(a, i32.const(1), Struct.create<Node>({ value: i32.const(9) }))
	const first = array.get(a, i32.const(0))
	const second = array.get(a, i32.const(1))
	if (ref.is_null(first)) {
		if (i32.eqz(ref.is_null(second))) {
			return struct.get(ref.as_non_null(second), 'value')
		}
	}
	return i32.const(-1)
}

// elements that cannot be null have to be given
// test: nonNull() => 4
export function nonNull() {
	const b = Arr.create<Boxes>(Struct.create<Node>({ value: i32.const(4) }), i32.const(3))
	return struct.get(array.get(b, i32.const(2)), 'value')
}

// an array is a reference like a struct, so it can be a field and be compared
// test: held() => 3
export function held() {
	const h = Struct.create<Holder>({
		words: array.new_fixed<Words>(i32.const(1), i32.const(2), i32.const(3)),
	})
	return array.len(struct.get(h, 'words'))
}

// test: identity() => 1
export function identity() {
	const a = array.new_default<Words>(i32.const(1))
	const b = a
	const c = array.new_default<Words>(i32.const(1))
	if (i32.eqz(ref.eq(a, c))) {
		if (ref.eq(a, b)) {
			return ref.eq(a, b)
		}
	}
	return i32.const(0)
}
