// a field is read and written with the instructions
// wat: /\(struct\.get \$Point \$x\s+\(local\.get \$p\)/
// wat: /\(struct\.set \$Counter \$n\s+\(local\.get \$c\)/
// wat: /\(struct\.get_u \$Packed \$b\s/
// wat: /\(struct\.get_s \$Packed \$s\s/
// wat: /\(struct\.get_s \$Packed \$b\s/
interface Point extends Struct {
	readonly x: i32
	readonly y: i32
}
interface Point3 extends Point {
	readonly z: i32
}
interface Counter extends Struct {
	n: i32
	next: Counter | null
}
interface Packed extends Struct {
	b: u8
	s: s8
}

// test: sum() => 7
export function sum() {
	const p = Struct.create<Point>({ x: i32.const(3), y: i32.const(4) })
	return i32.add(struct.get(p, 'x'), struct.get(p, 'y'))
}

// a field of the struct it extends is still a field
// test: inherited() => 9
export function inherited() {
	const p = Struct.create<Point3>({ x: i32.const(2), y: i32.const(3), z: i32.const(4) })
	return i32.add(struct.get(p, 'x'), i32.add(struct.get(p, 'y'), struct.get(p, 'z')))
}

// test: bumped(5) => 6
export function bumped(n: i32) {
	const c = Struct.create<Counter>({ n, next: null })
	struct.set(c, 'n', i32.add(struct.get(c, 'n'), i32.const(1)))
	return struct.get(c, 'n')
}

// test: chain() => 8
export function chain() {
	const b = Struct.create<Counter>({ n: i32.const(8), next: null })
	const a = Struct.create<Counter>({ n: i32.const(1), next: b })
	return struct.get(ref.as_non_null(struct.get(a, 'next')), 'n')
}

// a packed field is read as its type says, unless the read says how
// test: packed() => [255, -1, 255, -1]
export function packed(): [i32, i32, i32, i32] {
	const p = Struct.create<Packed>({ b: i32.const(255), s: i32.const(255) })
	return [struct.get(p, 'b'), struct.get(p, 's'), struct.get_u(p, 's'), struct.get_s(p, 'b')]
}
