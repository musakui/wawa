// property access is the instructions written another way, so it prints the same
// wat: /\(struct\.get \$Point \$x\s+\(local\.get \$p\)/
// wat: /\(struct\.set \$Counter \$n\s+\(local\.get \$c\)/
// wat: /\(struct\.get_u \$Packed \$b\s/
// wat: /\(struct\.get_s \$Packed \$s\s/
// wat: /\(array\.len \(local\.get \$a\)\)/
// wat: /\(i32\.const 3\)/
export const mem = Memory.create<{ min: 1 }>()

interface Point extends Struct {
	readonly x: i32
	readonly y: i32
}
interface Counter extends Struct {
	n: i32
	next: Counter | null
}
interface Packed extends Struct {
	b: u8
	s: s8
}
interface Words extends Arr<i32> {}

const keywords = Data.passive('abc')
const hey = Data.active(i32.const(32), 'hey')

// test: sum() => 7
export function sum() {
	const p = Struct.create<Point>({ x: i32.const(3), y: i32.const(4) })
	return i32.add(p.x, p.y)
}

// a field is assigned like a variable, and nests through a nullable link
// test: bumped(5) => 8
export function bumped(n: i32) {
	const c = Struct.create<Counter>({ n, next: null })
	c.n = i32.add(c.n, i32.const(1))
	const d = Struct.create<Counter>({ n: i32.const(1), next: c })
	ref.as_non_null(d.next).n = i32.add(ref.as_non_null(d.next).n, i32.const(2))
	return c.n
}

// both ways of writing it can be mixed
// test: mixed() => 12
export function mixed() {
	const c = Struct.create<Counter>({ n: i32.const(5), next: null })
	c.n = i32.add(struct.get(c, 'n'), i32.const(7))
	return struct.get(c, 'n')
}

// test: packed() => [255, -1]
export function packed(): [i32, i32] {
	const p = Struct.create<Packed>({ b: i32.const(255), s: i32.const(255) })
	return [p.b, p.s]
}

// test: length() => 5
export function length() {
	const a = array.new_default<Words>(i32.const(5))
	return a.length
}

// test: segments() => 38
export function segments() {
	return i32.add(keywords.length, i32.add(hey.length, hey.offset))
}

// structs

interface Animal extends Struct {
	legs: i32
}
interface Dog extends Animal {
	tail: i32
}
interface Segment extends Struct {
	readonly a: Point
	readonly b: Point
}
interface Box extends Struct {
	readonly inner: Counter
}

// a field of the struct it extends is read and written the same way
// test: inherited() => 14
export function inherited() {
	const d = Struct.create<Dog>({ legs: i32.const(4), tail: i32.const(7) })
	d.legs = i32.add(d.legs, i32.const(3))
	return i32.add(d.legs, d.tail)
}

// a struct in a field is read through
// test: nested() => 5
export function nested() {
	const s = Struct.create<Segment>({
		a: Struct.create<Point>({ x: i32.const(2), y: i32.const(0) }),
		b: Struct.create<Point>({ x: i32.const(7), y: i32.const(1) }),
	})
	return i32.sub(s.b.x, s.a.x)
}

// and written to, when it is the last field that is not `readonly`
// test: nestedSet() => 9
export function nestedSet() {
	const box = Struct.create<Box>({ inner: Struct.create<Counter>({ n: i32.const(1), next: null }) })
	box.inner.n = i32.const(9)
	return box.inner.n
}

// the struct is evaluated before the value, as it is in `struct.set(target(c), 'n', value())`
let seen = i32.const(0)
function target(c: Counter) {
	seen = i32.const(1)
	return c
}
function value() {
	return i32.mul(seen, i32.const(10))
}
// test: order() => 10
export function order() {
	seen = i32.const(0)
	const c = Struct.create<Counter>({ n: i32.const(0), next: null })
	target(c).n = value()
	return c.n
}

// a packed field keeps the low bits that were written
// test: packedSet() => [44, 44]
export function packedSet(): [i32, i32] {
	const p = Struct.create<Packed>({ b: i32.const(0), s: i32.const(0) })
	p.b = i32.const(300)
	p.s = i32.const(300)
	return [p.b, p.s]
}

// a reference field can be set to another struct, or to null
// test: links() => 3
export function links() {
	const a = Struct.create<Counter>({ n: i32.const(1), next: null })
	const b = Struct.create<Counter>({ n: i32.const(2), next: null })
	a.next = b
	return i32.add(ref.as_non_null(a.next).n, ref.is_null(b.next))
}

// a parameter, since TypeScript would narrow `a.next` to `null` once it is assigned
function ends(c: Counter) {
	return ref.is_null(c.next)
}
// test: unlinked() => [0, 1]
export function unlinked(): [i32, i32] {
	const b = Struct.create<Counter>({ n: i32.const(2), next: null })
	const a = Struct.create<Counter>({ n: i32.const(1), next: b })
	const before = ends(a)
	a.next = null
	return [before, ends(a)]
}

// a property of a parameter, a call and a module-level struct
let shared = Struct.create<Counter>({ n: i32.const(20), next: null })
function counterOf(n: i32) {
	return Struct.create<Counter>({ n, next: null })
}
// test: sources(3) => 26
export function sources(n: i32) {
	shared.n = i32.add(shared.n, i32.const(1))
	return i32.add(shared.n, i32.add(counterOf(n).n, i32.const(2)))
}

// arrays

interface Holder extends Struct {
	readonly words: Words
}
interface Nodes extends Arr<Counter | null> {}
interface Bytes extends Arr<u8> {}

// test: lengthOfField() => 4
export function lengthOfField() {
	const h = Struct.create<Holder>({ words: array.new_default<Words>(i32.const(4)) })
	return h.words.length
}

// test: lengthOfCall() => 6
export function lengthOfCall() {
	return array.new_default<Words>(i32.const(6)).length
}

// the length is read each time round a loop
// test: sumNodes() => 6
export function sumNodes() {
	const nodes = array.new_default<Nodes>(i32.const(3))
	for (let i = i32.const(0); i32.lt_s(i, nodes.length); i = i32.add(i, i32.const(1))) {
		array.set(nodes, i, Struct.create<Counter>({ n: i32.add(i, i32.const(1)), next: null }))
	}
	let total = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, nodes.length); i = i32.add(i, i32.const(1))) {
		total = i32.add(total, ref.as_non_null(array.get(nodes, i)).n)
	}
	return total
}

// a struct taken out of an array is written to like any other
// test: elementSet() => 10
export function elementSet() {
	const nodes = array.new_default<Nodes>(i32.const(2))
	array.set(nodes, i32.const(1), Struct.create<Counter>({ n: i32.const(1), next: null }))
	ref.as_non_null(array.get(nodes, i32.const(1))).n = i32.const(10)
	return ref.as_non_null(array.get(nodes, i32.const(1))).n
}

// segments

// the length of a segment is a constant, so it can say how much to copy
// test: copied() => 3
export function copied() {
	const b = array.new_data<Bytes>(keywords, i32.const(0), keywords.length)
	return b.length
}
