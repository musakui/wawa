// needs: narrowing, operators

// `x === null`, `x !== null` and `a === b` of two references are conditions, so TypeScript narrows
// what they test, and a use that needs a non-null reference is wrapped in `ref.as_non_null`.

interface Node extends Struct {
	value: i32
	next: Node | null
}

function push(list: Node | null, value: i32) {
	return Struct.create<Node>({ value, next: list })
}

function sum(list: Node | null) {
	let total = i32.const(0)
	let cur = list
	while (cur !== null) {
		total = i32.add(total, struct.get(cur, 'value'))
		cur = struct.get(cur, 'next')
	}
	return total
}

// 1 + 2 + 3 + 4, through a list that ends in null
// test: listSum() => 10
// wat: /ref\.as_non_null/
export function listSum() {
	let list: Node | null = null
	for (let i = i32.const(1); i <= i32.const(4); i = i32.add(i, i32.const(1))) {
		list = push(list, i)
	}
	return sum(list)
}

// test: isEmpty() => 1
export function isEmpty() {
	const list: Node | null = null
	if (list === null) {
		return i32.const(1)
	}
	return i32.const(0)
}

// `null` may be on either side, and `!` of a null check comes from `operators`
// test: nullFirst() => 1
export function nullFirst() {
	const list: Node | null = push(null, i32.const(7))
	if (null !== list) {
		if (!(struct.get(list, 'next') !== null)) {
			return i32.const(1)
		}
	}
	return i32.const(0)
}

// identity of two references, either of which may be null
// test: sameNode() => 1
export function sameNode() {
	const a = push(null, i32.const(1))
	const b = a
	const c = push(null, i32.const(1))
	let result = i32.const(0)
	if (a === b) {
		result = i32.add(result, i32.const(1))
	}
	if (a === c) {
		result = i32.add(result, i32.const(10))
	}
	return result
}

// TypeScript narrows after an assertion function too, and that is lowered the same way
function must(n: Node | null): asserts n is Node {
	ref.as_non_null(n)
}

// test: mustHave() => 5
export function mustHave() {
	const n: Node | null = push(null, i32.const(5))
	must(n)
	return struct.get(n, 'value')
}

// a function that says nothing of its result returns the nearest struct that all its returns are
interface Animal extends Struct {
	legs: i32
}

interface Dog extends Animal {
	tail: i32
}

interface Cat extends Animal {
	lives: i32
}

function pick(first: i32) {
	if (first) {
		return Struct.create<Dog>({ legs: i32.const(4), tail: i32.const(1) })
	}
	return Struct.create<Cat>({ legs: i32.const(4), lives: i32.const(9) })
}

// test: legsOf(1) => 4
// test: legsOf(0) => 4
export function legsOf(first: i32) {
	return struct.get(pick(first), 'legs')
}
