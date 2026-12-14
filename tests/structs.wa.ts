// the types come first, in one rec group because they refer to each other
// wat: /^(?:(?!\(func )[\s\S])*\(rec/
// wat: /\(type \$Counter \(struct \(field \$n \(mut i32\)\)\)\)/
// wat: /\(field \$next \(mut \(ref null \$Node\)\)\)/
// wat: /\(struct\.set \$Counter \$n\s+\(local\.get \$c\)/
// a null test is `ref.is_null`, and an inverted one is that and `i32.eqz`
// wat: /\(ref\.is_null \(local\.get \$list\)\)/
interface Point extends Struct {
	readonly x: i32
	readonly y: i32
}
interface Segment extends Struct {
	readonly a: Point
	readonly b: Point
}
// a field without `readonly` can be assigned
interface Counter extends Struct {
	n: i32
}
// a struct may refer to itself, and a link is nullable so a list can end
interface Node extends Struct {
	readonly value: i32
	next: Node | null
}

// test: norm2() => 25
export function norm2() {
	const p = Struct.create<Point>({ x: i32.const(3), y: i32.const(4) })
	return i32.add(
		i32.mul(struct.get(p, 'x'), struct.get(p, 'x')),
		i32.mul(struct.get(p, 'y'), struct.get(p, 'y')),
	)
}

function dx(s: Segment) {
	return i32.sub(struct.get(struct.get(s, 'b'), 'x'), struct.get(struct.get(s, 'a'), 'x'))
}

// test: width() => 7
export function width() {
	const a = Struct.create<Point>({ x: i32.const(2), y: i32.const(0) })
	const s = Struct.create<Segment>({
		a,
		b: Struct.create<Point>({ x: i32.const(9), y: i32.const(1) }),
	})
	return dx(s)
}

function bump(c: Counter) {
	struct.set(c, 'n', i32.add(struct.get(c, 'n'), i32.const(1)))
}

// test: count(5) => 5
// test: count(0) => 0
export function count(times: i32) {
	const c = Struct.create<Counter>({ n: i32.const(0) })
	for (let i = i32.const(0); i32.lt_s(i, times); i = i32.add(i, i32.const(1))) {
		bump(c)
	}
	return struct.get(c, 'n')
}

function push(list: Node | null, value: i32) {
	return Struct.create<Node>({ value, next: list })
}

function sum(list: Node | null) {
	let total = i32.const(0)
	let cur = list
	while (i32.eqz(ref.is_null(cur))) {
		total = i32.add(total, struct.get(ref.as_non_null(cur), 'value'))
		cur = struct.get(ref.as_non_null(cur), 'next')
	}
	return total
}

// 1 + 2 + 3 + 4, through a list that ends in null
// test: listSum(4) => 10
// test: listSum(0) => 0
export function listSum(n: i32) {
	let list: Node | null = null
	for (let i = i32.const(1); i32.le_s(i, n); i = i32.add(i, i32.const(1))) {
		list = push(list, i)
	}
	return sum(list)
}

// test: isEmpty(0) => 1
// test: isEmpty(3) => 0
export function isEmpty(n: i32) {
	let list: Node | null = null
	if (i32.gt_s(n, i32.const(0))) {
		list = push(list, n)
	}
	if (ref.is_null(list)) {
		return i32.const(1)
	}
	return i32.const(0)
}

// two references are the same struct, or not: fields that are equal do not matter
// test: identity() => 10
export function identity() {
	const a = Struct.create<Counter>({ n: i32.const(1) })
	const b = Struct.create<Counter>({ n: i32.const(1) })
	const alias = a
	let result = i32.const(0)
	if (ref.eq(a, alias)) {
		result = i32.add(result, i32.const(10))
	}
	if (ref.eq(a, b)) {
		result = i32.add(result, i32.const(1))
	}
	return result
}

// either side may be nullable
// wat: /\(ref\.eq\s+\(local\.get \$a\)\s+\(local\.get \$maybe\)\)/
function sameAsMaybe(a: Counter, maybe: Counter | null) {
	if (ref.eq(a, maybe)) {
		return i32.const(1)
	}
	return i32.const(0)
}

// the opposite of `ref.eq` is `i32.eqz` of it
// test: different() => 11
export function different() {
	const a = Struct.create<Counter>({ n: i32.const(1) })
	const b = Struct.create<Counter>({ n: i32.const(1) })
	let result = i32.const(0)
	if (i32.eqz(ref.eq(a, b))) {
		result = i32.add(result, i32.const(1))
	}
	result = i32.add(result, i32.mul(sameAsMaybe(a, a), i32.const(10)))
	return i32.add(result, sameAsMaybe(a, b))
}

// test: endOfList() => 1
export function endOfList() {
	const last = Struct.create<Node>({ value: i32.const(1), next: null })
	if (ref.is_null(struct.get(last, 'next'))) {
		return i32.const(1)
	}
	return i32.const(0)
}

function valueOf(n: Node) {
	return struct.get(n, 'value')
}

// nothing narrows a field: a use that needs a non-null reference says so
// test: narrowedField() => 7
export function narrowedField() {
	const tail = Struct.create<Node>({ value: i32.const(7), next: null })
	const head = Struct.create<Node>({ value: i32.const(1), next: tail })
	if (i32.eqz(ref.is_null(struct.get(head, 'next')))) {
		return valueOf(ref.as_non_null(struct.get(head, 'next')))
	}
	return i32.const(0)
}

// and neither a global
let current: Node | null = null

function store() {
	current = Struct.create<Node>({ value: i32.const(9), next: null })
}

// test: narrowedGlobal() => 9
export function narrowedGlobal() {
	store()
	if (i32.eqz(ref.is_null(current))) {
		return valueOf(ref.as_non_null(current))
	}
	return i32.const(0)
}
