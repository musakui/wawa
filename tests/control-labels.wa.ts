// needs: exceptions

// `break outer` leaves both loops
// test: firstProduct(12) => 26
// test: firstProduct(100) => -1
export function firstProduct(target: i32) {
	let found = i32.const(-1)
	outer: for (let i = i32.const(1); i32.lt_s(i, i32.const(10)); i = i32.add(i, i32.const(1))) {
		for (let j = i32.const(1); i32.lt_s(j, i32.const(10)); j = i32.add(j, i32.const(1))) {
			if (i32.eq(i32.mul(i, j), target)) {
				found = i32.add(i32.mul(i, i32.const(10)), j)
				break outer
			}
		}
	}
	return found
}

// `continue outer` goes on with the next `i`, and runs its update
// test: skipRest(4) => 8
export function skipRest(n: i32) {
	let total = i32.const(0)
	outer: for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		for (let j = i32.const(0); i32.lt_s(j, n); j = i32.add(j, i32.const(1))) {
			if (i32.eq(j, i32.const(2))) {
				continue outer
			}
			total = i32.add(total, i32.const(1))
		}
	}
	return total
}

// a label on a `while`, and on a statement that has two
// test: whileLabel() => 7
export function whileLabel() {
	let n = i32.const(0)
	a: b: while (i32.const(1)) {
		while (i32.const(1)) {
			n = i32.const(7)
			break b
		}
	}
	return n
}

// a label on a block can be left from inside it
// test: early(0) => 0
// test: early(1) => 1
// test: early(5) => 2
export function early(x: i32) {
	let r = i32.const(0)
	done: {
		if (i32.eqz(x)) {
			break done
		}
		r = i32.const(1)
		if (i32.eq(x, i32.const(1))) {
			break done
		}
		r = i32.const(2)
	}
	return r
}

// and a `break` with no label inside it is still about the loop around it
// test: blockInLoop(10) => 33
export function blockInLoop(n: i32) {
	let t = i32.const(0)
	for (let i = i32.const(0); i32.lt_s(i, n); i = i32.add(i, i32.const(1))) {
		skip: {
			if (i32.eq(i, i32.const(1))) {
				break skip
			}
			t = i32.add(t, i32.const(10))
		}
		if (i32.eq(i, i32.const(3))) {
			break
		}
		t = i32.add(t, i32.const(1))
	}
	return t
}

// a `finally` is run on the way out of the loops
// test: throughFinally() => 1
export function throughFinally() {
	let count = i32.const(0)
	outer: for (let i = i32.const(0); i32.lt_s(i, i32.const(3)); i = i32.add(i, i32.const(1))) {
		for (let j = i32.const(0); i32.lt_s(j, i32.const(3)); j = i32.add(j, i32.const(1))) {
			try {
				break outer
			} finally {
				count = i32.add(count, i32.const(1))
			}
		}
	}
	return count
}
