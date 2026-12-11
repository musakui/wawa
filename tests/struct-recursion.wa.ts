// a call that gives nothing back, which changes what it is given
interface Tree extends Struct {
	value: i32
	left: Tree | null
	right: Tree | null
}

function leaf(value: i32) {
	return Struct.create<Tree>({ value, left: null, right: null })
}

function branch(value: i32, left: Tree | null, right: Tree | null) {
	return Struct.create<Tree>({ value, left, right })
}

function total(t: Tree | null): i32 {
	if (ref.is_null(t)) {
		return i32.const(0)
	}
	const n = ref.as_non_null(t)
	return i32.add(
		struct.get(n, 'value'),
		i32.add(total(struct.get(n, 'left')), total(struct.get(n, 'right'))),
	)
}

function height(t: Tree | null): i32 {
	if (ref.is_null(t)) {
		return i32.const(0)
	}
	const n = ref.as_non_null(t)
	const l = height(struct.get(n, 'left'))
	const r = height(struct.get(n, 'right'))
	if (i32.gt_s(l, r)) {
		return i32.add(l, i32.const(1))
	}
	return i32.add(r, i32.const(1))
}

function double(t: Tree | null) {
	if (i32.eqz(ref.is_null(t))) {
		const n = ref.as_non_null(t)
		struct.set(n, 'value', i32.mul(struct.get(n, 'value'), i32.const(2)))
		double(struct.get(n, 'left'))
		double(struct.get(n, 'right'))
	}
}

//        1
//      2   3
//     4
function sample() {
	return branch(i32.const(1), branch(i32.const(2), leaf(i32.const(4)), null), leaf(i32.const(3)))
}

// test: treeTotal() => 10
export function treeTotal() {
	return total(sample())
}

// test: treeHeight() => 3
export function treeHeight() {
	return height(sample())
}

// test: doubled() => 20
export function doubled() {
	const t = sample()
	double(t)
	return total(t)
}
