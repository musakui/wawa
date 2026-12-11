interface Counter extends Struct {
	n: i32
}
interface Node extends Struct {
	value: i32
	next: Node | null
}

// `ref.eq` is the same as `===`, but gives a value. The same struct is not the same fields.
// wat: /\(ref\.eq\s+\(local\.get \$a\)\s+\(local\.get \$alias\)\)/
// test: identity() => 10
export function identity() {
	const a = Struct.create<Counter>({ n: i32.const(1) })
	const b = Struct.create<Counter>({ n: i32.const(1) })
	const alias = a
	return i32.add(i32.mul(ref.eq(a, alias), i32.const(10)), ref.eq(a, b))
}

// either side may be nullable, and so may both
// test: nulls() => 3
export function nulls() {
	const last = Struct.create<Node>({ value: i32.const(1), next: null })
	return i32.add(
		ref.eq(struct.get(last, 'next'), null),
		i32.mul(ref.eq(struct.get(last, 'next'), struct.get(last, 'next')), i32.const(2)),
	)
}

// wat: /\(ref\.is_null\s+\(struct\.get \$Node \$next/
// test: endOfList() => 1
export function endOfList() {
	const last = Struct.create<Node>({ value: i32.const(1), next: null })
	return ref.is_null(struct.get(last, 'next'))
}

// test: notEnd() => 0
export function notEnd() {
	const second = Struct.create<Node>({ value: i32.const(2), next: null })
	const first = Struct.create<Node>({ value: i32.const(1), next: second })
	return ref.is_null(struct.get(first, 'next'))
}

// `as_non_null` is `x` when it is there, and a trap when it is not
// wat: /\(ref\.as_non_null\s+\(local\.get \$maybe\)\)/
function unwrap(maybe: Node | null): Node {
	return ref.as_non_null(maybe)
}

function value(maybe: Node | null) {
	return struct.get(unwrap(maybe), 'value')
}

// test: present() => 7
export function present() {
	return value(Struct.create<Node>({ value: i32.const(7), next: null }))
}

// test: missing() throws WebAssembly.RuntimeError
export function missing() {
	const first = Struct.create<Node>({ value: i32.const(1), next: null })
	return value(struct.get(first, 'next'))
}
