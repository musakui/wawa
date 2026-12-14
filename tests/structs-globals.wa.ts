interface Point extends Struct {
	readonly x: i32
	readonly y: i32
}
interface Node extends Struct {
	value: i32
	next: Node | null
}
interface Segment extends Struct {
	readonly a: Point
	readonly b: Point
}

// a struct is a constant expression when everything it is made of is one
const origin = Struct.create<Point>({ x: i32.const(0), y: i32.const(0) })
const corner = Struct.create<Point>({ x: i32.const(3), y: i32.const(4) })
const empty = Struct.create<Node>({ value: i32.const(0), next: null })
const line = Struct.create<Segment>({
	a: Struct.create<Point>({ x: i32.const(1), y: i32.const(2) }),
	b: Struct.create<Point>({ x: i32.const(0), y: i32.const(0) }),
})
let shared = Struct.create<Node>({ value: i32.const(7), next: null })

// wat: /\(global \$corner\s+\(ref \$Point\)\s+\(struct\.new \$Point\s+\(i32\.const 3\)\s+\(i32\.const 4\)\)\s*\)/
// test: norm2() => 25
export function norm2() {
	return i32.add(
		i32.mul(struct.get(corner, 'x'), struct.get(corner, 'x')),
		i32.mul(struct.get(corner, 'y'), struct.get(corner, 'y')),
	)
}

// wat: /\(global \$empty \(ref \$Node\) \(struct\.new \$Node \(i32\.const 0\) \(ref\.null \$Node\)\)\)/
// test: emptyValue() => 0
export function emptyValue() {
	return struct.get(empty, 'value')
}

// a struct inside a struct is built in the initializer too, and `b` is a point at 0
// test: lineWidth() => -1
export function lineWidth() {
	return i32.sub(struct.get(struct.get(line, 'b'), 'x'), struct.get(struct.get(line, 'a'), 'x'))
}

// a global that is not `const` can be assigned
// test: swap() => 7
export function swap() {
	const old = struct.get(shared, 'value')
	shared = Struct.create<Node>({ value: i32.const(9), next: null })
	return old
}

export function usesOrigin() {
	return struct.get(origin, 'x')
}
