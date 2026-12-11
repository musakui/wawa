// a tuple can be the result of a function from another file
// needs: imports, tuples
// link: ./divmod.wa.ts
import { add_sub, divmod } from './divmod.wa.ts'

// 47 is 4 tens and 7
// test: split(47) => 407
export function split(x: i32) {
	const [q, r] = divmod(x, i32.const(10))
	return i32.add(i32.mul(q, i32.const(100)), r)
}

// lane 3 is 10 + 4 and 10 - 4
// test: lanes(10) => 14 + 6
export function lanes(x: i32) {
	const [sum, diff] = add_sub(i32x4.splat(x), i32x4.of(1, 2, 3, 4))
	return i32.add(i32x4.extract_lane(sum, 3), i32x4.extract_lane(diff, 3))
}
