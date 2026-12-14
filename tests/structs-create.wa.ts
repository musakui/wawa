interface Point extends Struct {
	x: i32
	y: i32
}
interface Mixed extends Struct {
	a: i64
	b: f32
	c: f64
	d: v128
}
interface Node extends Struct {
	value: i32
	next: Node | null
}
interface Empty extends Struct {}

// every field is given, and a field can be assigned after, since the fields are mutable
// test: filled(4) => 9
export function filled(n: i32) {
	const p = Struct.create<Point>({ x: i32.const(0), y: i32.const(5) })
	struct.set(p, 'x', n)
	return i32.add(struct.get(p, 'x'), struct.get(p, 'y'))
}

// every kind of number can be a field
// wat: /\(struct\.new \$Mixed\s+\(i64\.const 7\)/
// test: wide() => 7n
export function wide() {
	const m = Struct.create<Mixed>({
		a: i64.const(7),
		b: f32.const(1.5),
		c: f64.const(2),
		d: i32x4.of(0, 0, 0, 0),
	})
	return struct.get(m, 'a')
}

// a nullable reference is given as null, so a list starts out empty
// wat: /\(ref\.null \$Node\)/
// test: empty() => 1
export function empty() {
	const n = Struct.create<Node>({ value: i32.const(9), next: null })
	if (ref.is_null(struct.get(n, 'next'))) {
		return i32.const(1)
	}
	return i32.const(0)
}

// a struct with no fields has nothing to give, and two are two separate structs all the same
// wat: /\(struct\.new \$Empty\)/
// test: noFields() => 0
export function noFields() {
	const a = Struct.create<Empty>({})
	const b = Struct.create<Empty>()
	return ref.eq(a, b)
}
