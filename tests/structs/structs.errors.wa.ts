class Point extends Struct<{ readonly x: i32; readonly y: i32 }> {}
class Counter extends Struct<{ n: i32 }> {}
class Link extends Struct<{ next: Link | null }> {}

// declarations
export class Exported extends Struct<{ x: i32 }> {} // error: a struct cannot be exported
class WithMethod extends Struct<{ x: i32 }> {
	area() {
		// error: a struct has no members
		return i32.const(1)
	}
}
class BadField extends Struct<{ n: number }> {} // error: field type 'number' is not a WASM type
class Plain {} // error: unsupported syntax: classes

// the JS boundary
export function takesRef(p: Point) {
	// error: GC references (structs) cannot cross the JS boundary
	return p.x
}

export function returnsRef() {
	// error: GC references (structs) cannot cross the JS boundary
	return new Point({ x: i32.const(1), y: i32.const(2) })
}

// creating
function order() {
	return new Point({
		y: i32.const(1), // error: in declaration order
		x: i32.const(2), // error: in declaration order
	})
}

function missing() {
	return new Point({ x: i32.const(1) }) // ts: Property 'y' is missing
}

function extra() {
	return new Point({ x: i32.const(1), y: i32.const(2), z: i32.const(3) }) // error: in declaration order
}

function shorthand(x: i32) {
	return new Point({ x, y: x }) // error: write each field as `name: value`
}

function spread(p: Point) {
	return new Point({ ...p }) // error: write each field as `name: value`
}

function notAStruct() {
	return new Plain() // error: unsupported syntax: `new` on anything but a struct
}

// reading and writing
function immutable(p: Point) {
	p.x = i32.const(1) // error: field 'x' is `readonly`
}

function unknownField(p: Point) {
	return p.z // error: 'z' is not a field of Point
}

function optionalChain(l: Link | null) {
	return l?.next // error: unsupported syntax: optional chaining
}

function mutable(c: Counter) {
	c.n = i32.add(c.n, i32.const(1))
}

// null
function nullWithoutType() {
	const x = null // error: `null` needs a nullable struct type
	return i32.const(0)
}

function compareNumber(n: i32) {
	if (n === null) {
		// error: only a struct reference can be compared with `null`
		return i32.const(1)
	}
	return i32.const(0)
}

function compareRef(l: Link | null) {
	if (l !== null) {
		l.next = null
	}
	if (null === l) {
		return i32.const(1)
	}
	return i32.const(0)
}

// identity
function identityOfNumber(p: Point) {
	return Struct.eq(p, i32.const(2)) // error: compares structs
}

function identityArity(p: Point) {
	return Struct.eq(p) // ts: Expected 2 arguments, but got 1
}
