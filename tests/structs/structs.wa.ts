class Point extends Struct<{ readonly x: i32; readonly y: i32 }> {}
class Segment extends Struct<{ readonly a: Point; readonly b: Point }> {}
// a field without `readonly` can be assigned
class Counter extends Struct<{ n: i32 }> {}
// a struct may refer to itself, and a link is nullable so a list can end
class Node extends Struct<{ readonly value: i32; next: Node | null }> {}

export function norm2() {
	const p = new Point({ x: i32.const(3), y: i32.const(4) })
	return i32.add(i32.mul(p.x, p.x), i32.mul(p.y, p.y))
}

function dx(s: Segment) {
	return i32.sub(s.b.x, s.a.x)
}

export function width() {
	const a = new Point({ x: i32.const(2), y: i32.const(0) })
	const s = new Segment({ a: a, b: new Point({ x: i32.const(9), y: i32.const(1) }) })
	return dx(s)
}

function bump(c: Counter) {
	c.n = i32.add(c.n, i32.const(1))
}

export function count(times: i32) {
	const c = new Counter({ n: i32.const(0) })
	for (let i = i32.const(0); i32.lt_s(i, times); i = i32.add(i, i32.const(1))) {
		bump(c)
	}
	return c.n
}

function push(list: Node | null, value: i32) {
	return new Node({ value: value, next: list })
}

function sum(list: Node | null) {
	let total = i32.const(0)
	let cur = list
	while (cur !== null) {
		total = i32.add(total, cur.value)
		cur = cur.next
	}
	return total
}

export function listSum(n: i32) {
	let list: Node | null = null
	for (let i = i32.const(1); i32.le_s(i, n); i = i32.add(i, i32.const(1))) {
		list = push(list, i)
	}
	return sum(list)
}

export function isEmpty(n: i32) {
	let list: Node | null = null
	if (i32.gt_s(n, i32.const(0))) {
		list = push(list, n)
	}
	if (list === null) {
		return i32.const(1)
	}
	return i32.const(0)
}

// TypeScript narrows `list` to non-null in the first arm
function head(list: Node | null) {
	return list !== null ? list.value : i32.const(-1)
}

// a non-null arm and a null one make a nullable result
function wrap(flag: i32, node: Node): Node | null {
	return flag ? node : null
}

export function conditionalNull(n: i32) {
	const node = new Node({ value: n, next: null })
	return i32.add(head(wrap(i32.const(1), node)), head(wrap(i32.const(0), node)))
}

// two references are the same struct, or not: fields that are equal do not matter
export function identity() {
	const a = new Counter({ n: i32.const(1) })
	const b = new Counter({ n: i32.const(1) })
	const alias = a
	return i32.add(i32.mul(Struct.eq(a, alias), i32.const(10)), Struct.eq(a, b))
}

export function endOfList() {
	const last = new Node({ value: i32.const(1), next: null })
	return Struct.eq(last.next, null)
}

// the fields may be named by a type alias, which the checker resolves
type PairFields = { readonly lo: i32; hi: i32 }
class Pair extends Struct<PairFields> {}

export function aliased() {
	const p = new Pair({ lo: i32.const(3), hi: i32.const(4) })
	return i32.add(p.lo, p.hi)
}
